// src/main/modules/sales/sales.invoices.accounting-setup.ts
import { readSalesFx, ledgerSupportsCurrency } from './sales.exchange-rate.service'
import { isCurrencyCode } from '../../../shared/contracts/money'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { LedgerAccount, PostingRule } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice, accountingFailure } from '../accounting/accounting.access'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesCustomer } from './sales.orders.eligibility'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'
import { isSalesAccountingSetupScope, isApplySalesAccountingSetupRequest } from '../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import type { SalesAccountingSetupScope, ApplySalesAccountingSetupRequest, SalesAccountingSetupResult, SalesAccountingSetupAction, SalesAccountingSetupBlocker } from '../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'

type Tx = Prisma.TransactionClient
const setupKey = 'METABASE:SALES_ACCOUNTING_V1'
const ruleSet = 'METABASE-SALES-V1'
const definitions = [
  { code: 'SAL-AR', name: 'Trade receivables', type: 'ASSET', normalBalance: 'DEBIT', requiresPartyAccount: true, action: 'CREATE_RECEIVABLE_LEDGER' },
  { code: 'SAL-REV', name: 'Sales revenue', type: 'REVENUE', normalBalance: 'CREDIT', requiresPartyAccount: false, action: 'CREATE_REVENUE_LEDGER' },
  { code: 'SAL-COGS', name: 'Cost of goods sold', type: 'COST_OF_GOODS_SOLD', normalBalance: 'DEBIT', requiresPartyAccount: false, action: 'CREATE_COGS_LEDGER' }
] as const
const ruleDefinitions = [
  { ruleCode: 'SAL-AR-DR', side: 'DEBIT', amountSource: 'TOTAL_AMOUNT', requiresPartyAccount: true },
  { ruleCode: 'SAL-REV-CR', side: 'CREDIT', amountSource: 'TOTAL_AMOUNT', requiresPartyAccount: false },
  { ruleCode: 'SAL-COGS-DR', side: 'DEBIT', amountSource: 'COST_AMOUNT', requiresPartyAccount: false },
  { ruleCode: 'SAL-INV-CR', side: 'CREDIT', amountSource: 'COST_AMOUNT', requiresPartyAccount: false }
] as const
const conflict = (): never => { throw new RpcFault('CONFLICT') }
const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value, (_, item: unknown) => {
  if (typeof item === 'bigint') return item.toString()
  if (item && typeof item === 'object' && !Array.isArray(item)) return Object.fromEntries(Object.entries(item).sort(([a],[b]) => a.localeCompare(b)))
  return item
})).digest('hex')

async function audit(tx: Tx, actor: SalesActor, legalEntityId: string, resourceType: string, id: string,
  before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject, beforeVersion: number | null, version: number): Promise<void> {
  const chainKey = `accounting.sales-setup.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey }, orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) return conflict()
  const eventId = randomUUID(), occurredAt = new Date(), originNodeKey = `desktop:${actor.deviceId}`
  const changedFieldsSnapshot = { names: Object.keys(after).filter(k => before === null || before[k] !== after[k]).sort() }
  const actionCode = 'SALES_ACCOUNTING_SETUP'
  const envelope = { eventId, tenantId: actor.tenantId, legalEntityId, actionCode, resourceType, id, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, chainKey, originNodeKey, chainSequence: chainSequence.toString(),
    previousEventHash: previous?.eventHash ?? null, occurredAt: occurredAt.toISOString(), before, after, beforeVersion, version, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: { eventId, tenantId: actor.tenantId, legalEntityId, branchId: null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP', actionCode, resourceType, resourceId: id,
    resourceLegalEntityId: legalEntityId, resourceBranchId: null, resourceVersionBefore: beforeVersion, resourceVersionAfter: version,
    beforeSnapshot: before ?? Prisma.DbNull, afterSnapshot: after, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: before ? hash(before) : null, afterStateHash: hash(after), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false, isFinancialEvent: true, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'accounting.sales-setup.v1', payloadRedacted: true, payloadOmitted: false, originNodeKey,
    originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'accounting.sales-setup.v1', postingPerformed: false }, occurredAt }, select: { id: true } })
}

function ledgerUsable(account: LedgerAccount, currency: string): boolean {
  return account.status === 'ACTIVE' && !account.archivedAt && account.isPostable && account.allowAutomaticPosting &&
    !account.isCashAccount && !account.isBankAccount && !account.isTaxAccount && !account.requiresBankReconciliation &&
    account.version < 2147483647 && (account.currencyPolicy === 'BASE_ONLY' || account.currencyPolicy === 'MULTI_CURRENCY' ||
      (account.currencyPolicy === 'SPECIFIC_CURRENCY' && account.currencyCode === currency))
}
function matchesRule(rule: PostingRule, index: number, accountId: string | undefined, now: Date): boolean {
  const spec = ruleDefinitions[index]
  return !!spec && !!accountId && rule.ledgerAccountId === accountId && rule.ruleSetKey === ruleSet && rule.ruleVersion === 1 &&
    rule.ruleCode === spec.ruleCode && rule.lineNumber === index + 1 && rule.side === spec.side && rule.amountSource === spec.amountSource &&
    rule.requiresPartyAccount === spec.requiresPartyAccount && rule.branchId === null && rule.status === 'ACTIVE' && !rule.archivedAt &&
    rule.accountSource === 'FIXED' && rule.currencyBasis === 'BASE_CURRENCY' && rule.effectiveFrom <= now && rule.effectiveUntil === null &&
    !!rule.approvedAt && rule.approvedAt <= now && !!rule.approvedById && !!rule.approvalReference && !!rule.activatedAt && rule.activatedAt <= now &&
    !rule.appliesToReturns && !rule.appliesToReversals && rule.requireNonNegativeAmount && !rule.transactionTypeKey && !rule.documentSubtypeKey &&
    !rule.taxCategoryCode && !rule.paymentMethodCode && !rule.productCategoryCode && rule.matchingConditions === null &&
    rule.calculationSettings === null && rule.accountResolutionSettings === null
}
async function plan(tx: Tx, actor: SalesActor, input: SalesAccountingSetupScope, now: Date) {
  const request = { legalEntityId: input.legalEntityId, branchId: input.branchId, invoiceId: input.invoiceId, version: input.version }
  const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId }
  let currencyCode: string | null = null
  const blocked = (blocker: SalesAccountingSetupBlocker) => ({ result: { ...request, status: 'BLOCKED', currencyCode,
    actions: [], blocker, fingerprint: null } satisfies SalesAccountingSetupResult, state: null } as const)
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
  if (await localSalesOwnerBlocker(tx, actor, input.legalEntityId, input.branchId)) return blocked('OWNER_OR_SETTINGS_REQUIRED')
  if (await tx.userMembership.count({ where: { tenantId: actor.tenantId, status: { notIn: ['REVOKED','LEFT'] } } }) !== 1) return blocked('OWNER_OR_SETTINGS_REQUIRED')
  const invoice = await tx.salesInvoice.findFirst({ where: { ...scope, branchId: input.branchId, id: input.invoiceId }, include: { currencyTotals: true } })
  if (!invoice || invoice.version !== input.version || !invoice.customerPartyId || !['DRAFT','APPROVED'].includes(invoice.status) ||
    invoice.source !== 'DELIVERY_NOTE' || invoice.postedAt || invoice.cancelledAt || invoice.voidedAt || invoice.rejectedAt) return blocked('INVOICE_NOT_ELIGIBLE')
  await verifySalesCustomer(tx, actor, invoice.customerPartyId, true)
  const settings = await tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } })
  const currency = invoice.currencyTotals[0]?.currencyCode
  if (invoice.currencyTotals.length !== 1 || !isCurrencyCode(currency) || !settings) return blocked('FUNCTIONAL_CURRENCY_REQUIRED')
  currencyCode = currency
  const fx=await readSalesFx(tx,scope,currency,now),baseCurrencyCode=fx.baseCurrencyCode
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, startsAt: { lte: now }, endsAt: { gt: now }, status: 'OPEN' }, take: 2 })
  const period = periods[0]
  if (periods.length !== 1 || !period || period.type !== 'REGULAR' || !period.allowAutomaticPosting || period.baseCurrencyCode !== baseCurrencyCode ||
    !period.openedAt || period.openedAt > now || !period.openedById || period.version >= 2147483647 || period.postedEntryCount < 0n ||
    period.expectedEntryCount < period.postedEntryCount || period.expectedEntryCount >= 9223372036854775807n ||
    !await tx.fiscalYear.findFirst({ where: { ...scope, id: period.fiscalYearId, status: 'OPEN', startsAt: { lte: period.startsAt }, endsAt: { gte: period.endsAt } }, select: { id: true } })) return blocked('OPEN_PERIOD_REQUIRED')
  const inventory = await tx.ledgerAccount.findFirst({ where: { ...scope, code: 'PUR-INV' } })
  if (!inventory || inventory.sourceKey !== 'METABASE:PURCHASE_ACCOUNTING_V1' || !ledgerUsable(inventory, baseCurrencyCode) || !ledgerSupportsCurrency(inventory,baseCurrencyCode,baseCurrencyCode) || inventory.type !== 'ASSET' ||
    inventory.normalBalance !== 'DEBIT' || inventory.requiresPartyAccount) return blocked('INVENTORY_ACCOUNT_REQUIRED')
  const purchaseWhere = { ...scope, lineKey: 'INVENTORY', sourceDocumentType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] as ['PURCHASE_INVOICE', 'OPENING_BALANCE'] },
    entry: { is: { sourceType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] as ['PURCHASE_INVOICE', 'OPENING_BALANCE'] }, status: 'POSTED' as const } } }
  if (await tx.journalLine.count({ where: { ...purchaseWhere, ledgerAccountId: { not: inventory.id } } }) ||
    !await tx.journalLine.count({ where: { ...purchaseWhere, ledgerAccountId: inventory.id, debitMinor: { gt: 0n }, creditMinor: 0n } })) return blocked('INVENTORY_ACCOUNT_REQUIRED')
  const accounts = await tx.ledgerAccount.findMany({ where: { ...scope, code: { in: definitions.map(row => row.code) } } })
  const ledgers = definitions.map(spec => accounts.find(row => row.code === spec.code))
  const actions: SalesAccountingSetupAction[] = []
  for (const [index, spec] of definitions.entries()) {
    const existing = ledgers[index]
    if (!existing) actions.push(spec.action)
    else if (existing.sourceKey !== setupKey || !ledgerUsable(existing, index===0?currency:baseCurrencyCode) || existing.type !== spec.type ||
      existing.normalBalance !== spec.normalBalance || existing.requiresPartyAccount !== spec.requiresPartyAccount ||
      existing.allowManualPosting || (existing.currencyPolicy !== 'BASE_ONLY' && !(index===0&&existing.currencyPolicy==='MULTI_CURRENCY')) || existing.currencyCode !== null) return blocked('LEDGER_CONFLICT')
    else if(index===0&&currency!==baseCurrencyCode&&existing.currencyPolicy==='BASE_ONLY') actions.push('EXPAND_RECEIVABLE_CURRENCY')
  }
  const rules = await tx.postingRule.findMany({ where: { ...scope, OR: [
    { sourceType: 'SALES_INVOICE', postingPurpose: 'PRIMARY' }, { ruleSetKey: ruleSet }, { ruleCode: { in: ruleDefinitions.map(row => row.ruleCode) } }
  ] }, orderBy: { lineNumber: 'asc' }, take: 5 })
  const ledgerIds = [...ledgers.map(row => row?.id), inventory.id]
  if (rules.length === 0) actions.push('CREATE_POSTING_RULES')
  else if (rules.length !== 4 || rules.some((rule,index) => rule.sourceType !== 'SALES_INVOICE' || rule.postingPurpose !== 'PRIMARY' ||
    !matchesRule(rule,index,ledgerIds[index],now))) return blocked('RULE_CONFLICT')
  const accountScope = { ...scope, partyId: invoice.customerPartyId, currencyCode: currency, accountType: 'RECEIVABLE' as const }
  if (await tx.partyCreditTerm.count({ where: { ...scope, partyId: invoice.customerPartyId, accountType: 'RECEIVABLE', status: { in: ['DRAFT','ACTIVE','SUSPENDED'] } } })) return blocked('CUSTOMER_CREDIT_POLICY_EXISTS')
  const party = await tx.partyAccount.findFirst({ where: accountScope, include: { _count: { select: {
    creditTerms: true, balanceSnapshots: true, statementSnapshots: true, payments: true, paymentAllocations: true, refunds: true, journalLines: true
  } } } })
  if (!party) actions.push('CREATE_CUSTOMER_ACCOUNT')
  else {
    if (party.status !== 'ACTIVE' || party.archivedAt || party.closedAt || party.suspendedAt || party.holdReasonCode || party.requireCreditApproval ||
      party.version >= 2147483647) return blocked('CUSTOMER_ACCOUNT_CONFLICT')
    if (party.ledgerAccountId === null) {
      if (party.isSystemProtected || party.openingBalanceMinor !== 0n || party.openingBalanceDate || party.openingBalanceReference || party.lastActivityAt ||
        party.lastReconciledAt || party.lastReconciliationReference || Object.values(party._count).some(count => count !== 0)) return blocked('CUSTOMER_ACCOUNT_CONFLICT')
      actions.push('LINK_CUSTOMER_ACCOUNT')
    } else if (party.ledgerAccountId !== ledgers[0]?.id) return blocked('CUSTOMER_ACCOUNT_CONFLICT')
  }
  const fingerprint = hash({ request, scope, actor: [actor.userId,actor.membershipId,actor.deviceId,actor.sessionId], currency, actions,
    invoice: [invoice.id,invoice.version,invoice.customerPartyId,invoice.status], period, inventory, ledgers, rules, party })
  const result: SalesAccountingSetupResult = { ...request, status: actions.length ? 'PREVIEW' : 'READY', currencyCode: currency,
    actions, blocker: null, fingerprint }
  return { result, state: { scope, currency, inventory, ledgers, party, accountScope } } as const
}

export async function prepareSalesAccounting(tx: Tx, actor: SalesActor, input: SalesAccountingSetupScope | ApplySalesAccountingSetupRequest, now: Date): Promise<SalesAccountingSetupResult> {
  const apply = isApplySalesAccountingSetupRequest(input)
  if (!apply && !isSalesAccountingSetupScope(input)) throw new RpcFault('INVALID_PAYLOAD')
  const planned = await plan(tx,actor,input,now)
  if (!apply || !planned.state) return planned.result
  if (input.fingerprint !== planned.result.fingerprint) return conflict()
  if (!planned.result.actions.length) return planned.result
  const { scope,currency,inventory,ledgers,party,accountScope } = planned.state
  const actions = planned.result.actions
  const actorFields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  const log = (type: string, id: string, before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject, version: number | null) =>
    audit(tx,actor,scope.legalEntityId,type,id,before,after,version,(version ?? 0) + 1)
  const ids: string[] = []
  for (const [index,spec] of definitions.entries()) {
    const old = ledgers[index]
    if (old) {
      if(index===0&&actions.includes('EXPAND_RECEIVABLE_CURRENCY')){
        const updated=await tx.ledgerAccount.updateMany({where:{...scope,id:old.id,version:old.version,sourceKey:setupKey,currencyPolicy:'BASE_ONLY',currencyCode:null},data:{currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:{increment:1}}})
        if(updated.count!==1)return conflict()
        await log('LEDGER_ACCOUNT',old.id,{currencyPolicy:'BASE_ONLY'},{currencyPolicy:'MULTI_CURRENCY'},old.version)
      }
      ids.push(old.id); continue
    }
    if (!actions.includes(spec.action)) return conflict()
    const row = await tx.ledgerAccount.create({ data: { ...scope,...actorFields,code: spec.code,name: spec.name,normalizedName: spec.name.toLowerCase(),
      type: spec.type,normalBalance: spec.normalBalance,requiresPartyAccount: spec.requiresPartyAccount,currencyPolicy: index===0?'MULTI_CURRENCY':'BASE_ONLY',status: 'ACTIVE',
      activatedAt: now,isPostable: true,allowAutomaticPosting: true,allowManualPosting: false,sourceKey: setupKey }, select: { id: true } })
    ids.push(row.id)
    await log('LEDGER_ACCOUNT',row.id,null,{ code: spec.code,status: 'ACTIVE',type: spec.type,normalBalance: spec.normalBalance,requiresPartyAccount: spec.requiresPartyAccount },null)
  }
  ids.push(inventory.id)
  if (new Set(ids).size !== 4) return conflict()
  if (actions.includes('CREATE_POSTING_RULES')) {
    for (const [index,spec] of ruleDefinitions.entries()) {
      const row = await tx.postingRule.create({ data: { ...scope,...actorFields,...spec,ledgerAccountId: ids[index],branchId: null,
        ruleSetKey: ruleSet,ruleVersion: 1,lineNumber: index+1,name: spec.ruleCode,status: 'ACTIVE',sourceType: 'SALES_INVOICE',postingPurpose: 'PRIMARY',
        accountSource: 'FIXED',currencyBasis: 'BASE_CURRENCY',requireNonNegativeAmount: true,effectiveFrom: now,approvedAt: now,approvedById: actor.userId,activatedAt: now,
        approvalReference: `LOCAL_OWNER_SETUP:${input.fingerprint}` }, select: { id: true } })
      await log('POSTING_RULE',row.id,null,{ ...spec,ledgerAccountId: ids[index],ruleSetKey: ruleSet,ruleVersion: 1,status: 'ACTIVE' },null)
    }
  }
  if (actions.includes('CREATE_CUSTOMER_ACCOUNT')) {
    const rows = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CASE WHEN length(ltrim(substr(accountCode, 5), '0')) > 12 THEN 999999999999 ELSE CAST(substr(accountCode, 5) AS INTEGER) END),0) AS TEXT) AS maximum FROM PartyAccount WHERE tenantId = ${scope.tenantId} AND legalEntityId = ${scope.legalEntityId} AND accountCode GLOB 'PAC-*' AND length(substr(accountCode,5)) >= 1 AND substr(accountCode,5) NOT GLOB '*[^0-9]*'`)
    const maximum = rows[0]?.maximum
    if (!maximum || !/^\d{1,12}$/.test(maximum) || BigInt(maximum) >= 999999999999n) return conflict()
    const accountCode = `PAC-${(BigInt(maximum)+1n).toString().padStart(6,'0')}`
    const row = await tx.partyAccount.create({ data: { ...accountScope,...actorFields,ledgerAccountId: ids[0],accountCode,status: 'ACTIVE',openingBalanceMinor: 0n,requireCreditApproval: false }, select: { id: true } })
    await log('PARTY_ACCOUNT',row.id,null,{ accountCode,ledgerAccountId: ids[0],currencyCode: currency,status: 'ACTIVE' },null)
  } else if (actions.includes('LINK_CUSTOMER_ACCOUNT')) {
    if (!party) return conflict()
    const changed = await tx.partyAccount.updateMany({ where: { ...accountScope,id: party.id,version: party.version,ledgerAccountId: null,status: 'ACTIVE',openingBalanceMinor: 0n },
      data: { ledgerAccountId: ids[0],updatedById: actor.userId,version: { increment: 1 } } })
    if (changed.count !== 1) return conflict()
    await log('PARTY_ACCOUNT',party.id,{ ledgerAccountId: null },{ ledgerAccountId: ids[0] },party.version)
  }
  const after = await plan(tx,actor,input,new Date())
  if (after.result.status !== 'READY' || !after.result.fingerprint) return conflict()
  return { ...after.result,status: 'APPLIED',actions }
}

async function setup(context: RpcContext,input: SalesAccountingSetupScope | ApplySalesAccountingSetupRequest): Promise<SalesAccountingSetupResult> {
  const apply = isApplySalesAccountingSetupRequest(input)
  if (!apply && !isSalesAccountingSetupScope(input)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorizeSalesOperation(context,SALES_PERMISSIONS.INVOICES_POST,input.legalEntityId,input.branchId)
  const authorities = await Promise.all([
    authorizeSalesOperation(context,SALES_PERMISSIONS.INVOICES_VIEW,input.legalEntityId,input.branchId),
    authorizeSalesOperation(context,SALES_PERMISSIONS.INVOICES_MANAGE,input.legalEntityId,input.branchId),
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,input.legalEntityId),
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.PERIODS_VIEW,input.legalEntityId),
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,input.legalEntityId),
    authorizePartiesOperation(context,PARTIES_PERMISSIONS.VIEW),authorizePartiesOperation(context,PARTIES_PERMISSIONS.MANAGE),
    authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW),authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
  ])
  if (!authorities.every(other => other.tenantId === actor.tenantId && other.userId === actor.userId && other.membershipId === actor.membershipId &&
    other.deviceId === actor.deviceId && other.sessionId === actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  try { return await db.$transaction(tx => prepareSalesAccounting(tx,actor,input,new Date()),{ isolationLevel: 'Serializable',timeout: 30000 }) }
  catch (error: unknown) { return accountingFailure(error) }
}
export const salesAccountingSetupService = {
  preview(context: RpcContext,input: SalesAccountingSetupScope): Promise<SalesAccountingSetupResult> {
    if (!isSalesAccountingSetupScope(input)) throw new RpcFault('INVALID_PAYLOAD')
    return setup(context,input)
  },
  apply(context: RpcContext,input: ApplySalesAccountingSetupRequest): Promise<SalesAccountingSetupResult> {
    if (!isApplySalesAccountingSetupRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    return setup(context,input)
  }
}
