// src/main/modules/purchasing/purchasing.invoices.accounting-setup.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { LedgerAccount, PostingRule } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice, accountingFailure } from '../accounting/accounting.access'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { isPurchaseAccountingSetupRequest } from '../../../shared/contracts/purchase-invoices'
import type { PurchaseAccountingSetupRequest, PurchaseAccountingSetupResult, PurchaseAccountingSetupAction } from '../../../shared/contracts/purchase-invoices'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

type Tx = Prisma.TransactionClient
const setupKey = 'METABASE:PURCHASE_ACCOUNTING_V1'
const inventoryCode = 'PUR-INV'
const payableCode = 'PUR-AP'
const taxCode = 'PUR-TAX-REC'
const taxRuleCode = 'PUR-TAX-DR'
const ruleSet = 'METABASE-PURCHASE-V1'
const laborCode = 'PUR-LABOR'
const laborRuleCode = 'PUR-LABOR-DR'
const laborPurpose = 'INVOICE_LABOR'
const laborSetupKey = 'METABASE:PURCHASE_LABOR_V1'
const conflict = (): never => { throw new RpcFault('CONFLICT') }
const denied = (): never => { throw new RpcFault('ACCESS_DENIED') }
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v, (_, x) => {
  if (typeof x === 'bigint') return x.toString()
  if (x && typeof x === 'object' && !Array.isArray(x)) return Object.fromEntries(Object.entries(x).sort(([a],[b]) => a.localeCompare(b)))
  return x
})).digest('hex')

function localParts(date: Date, zone: string): number[] {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  return ['year','month','day','hour','minute','second'].map(k => Number(parts.find(p => p.type === k)?.value))
}

export function fiscalBoundary(year: number, month: number, day: number, zone: string): Date {
  if (!Number.isInteger(year) || year < 1900 || year > 9998 || !Number.isInteger(month) || month < 1 || month > 12 ||
    !Number.isInteger(day) || day < 1 || day > 31) return conflict()
  const target = Date.UTC(year, month - 1, day)
  const expected = new Date(target)
  if (expected.getUTCMonth() !== month - 1 || expected.getUTCDate() !== day) return conflict()
  let instant = target
  for (let i = 0; i < 4; i++) {
    const [y,m,d,h,min,s] = localParts(new Date(instant), zone)
    const difference = target - Date.UTC(y,m-1,d,h,min,s)
    if (difference === 0) return new Date(instant)
    instant += difference
  }
  return conflict()
}

async function assertSoleOwner(tx: Tx, actor: PurchasingActor, now: Date): Promise<void> {
  const [members, role] = await Promise.all([
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId, status: { notIn: ['REVOKED','LEFT'] } }, take: 2 }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId, code: 'OWNER', kind: 'TENANT',
      status: 'ACTIVE', archivedAt: null, isSystemProtected: true, isAssignable: false }, select: { id: true } })
  ])
  const member = members[0]
  if (members.length !== 1 || !member || member.id !== actor.membershipId || member.userId !== actor.userId ||
    member.status !== 'ACTIVE' || member.archivedAt || (member.expiresAt && member.expiresAt <= now) || !role) return denied()
  if (!await tx.roleAssignment.findFirst({ where: { tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null, validFrom: { lte: now },
    OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, select: { id: true } })) return denied()
}

export async function audit(tx: Tx, actor: PurchasingActor, legalEntityId: string, resourceType: string, id: string,
  before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject, beforeVersion: number | null, version: number, opening = false, branchId: string | null = null): Promise<void> {
  const format = opening ? 'accounting.opening.v1' : 'accounting.purchase-setup.v1'
  const chainKey = `${format}:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey }, orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) return conflict()
  const eventId = randomUUID(), occurredAt = new Date(), originNodeKey = `desktop:${actor.deviceId}`
  const changedFieldsSnapshot = { names: Object.keys(after).filter(k => before === null || before[k] !== after[k]).sort() }
  const journalPosting = opening && resourceType === 'JOURNAL_ENTRY'
  const actionCode = journalPosting ? 'OPENING_JOURNAL_POST' : opening ? 'OPENING_ACCOUNTING_SETUP' : 'PURCHASE_ACCOUNTING_SETUP'
  const envelope = { eventId, tenantId: actor.tenantId, legalEntityId, ...(opening ? { branchId } : {}), actionCode, resourceType, id, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, chainKey, originNodeKey, chainSequence: chainSequence.toString(),
    previousEventHash: previous?.eventHash ?? null, occurredAt: occurredAt.toISOString(), before, after, beforeVersion, version, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: { eventId, tenantId: actor.tenantId, legalEntityId, branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP', actionCode, resourceType, resourceId: id,
    resourceLegalEntityId: legalEntityId, resourceBranchId: branchId, resourceVersionBefore: beforeVersion, resourceVersionAfter: version,
    beforeSnapshot: before ?? Prisma.DbNull, afterSnapshot: after, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: before ? hash(before) : null, afterStateHash: hash(after), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false, isFinancialEvent: true, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: format, payloadRedacted: true, payloadOmitted: false, originNodeKey,
    originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format, postingPerformed: journalPosting }, occurredAt }, select: { id: true } })
}

function validSetupAccount(account: LedgerAccount, tax: boolean): boolean {
  return account.sourceKey === setupKey && account.status === 'ACTIVE' && account.archivedAt === null &&
    account.isPostable && account.allowAutomaticPosting && !account.allowManualPosting &&
    (account.currencyPolicy === 'BASE_ONLY' || account.code===payableCode&&account.currencyPolicy==='MULTI_CURRENCY') && account.currencyCode === null && !account.isCashAccount &&
    !account.isBankAccount && account.isTaxAccount === tax && !account.requiresBankReconciliation &&
    (!tax || (account.type === 'ASSET' && account.normalBalance === 'DEBIT' && !account.requiresPartyAccount))
}

function validSetupRule(rule: PostingRule, version: 1 | 2, line: number, ledgerAccountId: string, now: Date, historical: boolean): boolean {
  const credit = line === 2, tax = line === 3
  return rule.ruleSetKey === ruleSet && rule.ruleVersion === version && rule.lineNumber === line &&
    rule.ruleCode === (credit ? 'PUR-AP-CR' : tax ? taxRuleCode : 'PUR-INV-DR') &&
    rule.sourceType === 'PURCHASE_INVOICE' && rule.branchId === null && rule.archivedAt === null &&
    rule.status === (historical ? 'SUPERSEDED' : 'ACTIVE') && rule.ledgerAccountId === ledgerAccountId &&
    rule.side === (credit ? 'CREDIT' : 'DEBIT') && rule.requiresPartyAccount === credit &&
    rule.postingPurpose === 'PRIMARY' && rule.amountSource === (tax ? 'TAX_AMOUNT' : credit || version === 1 ? 'TOTAL_AMOUNT' : 'NET_AMOUNT') &&
    rule.accountSource === (tax ? 'TAX_RECOVERABLE' : 'FIXED') && rule.currencyBasis === 'BASE_CURRENCY' &&
    rule.effectiveFrom <= now && (historical
      ? rule.effectiveUntil !== null && rule.supersededAt !== null && rule.effectiveUntil.getTime() === rule.supersededAt.getTime() &&
        rule.effectiveUntil >= rule.effectiveFrom && rule.effectiveUntil <= now
      : rule.effectiveUntil === null && rule.supersededAt === null) &&
    rule.approvedAt !== null && rule.approvedAt <= now && !!rule.approvedById &&
    typeof rule.approvalReference === 'string' && /^LOCAL_OWNER_SETUP:[a-f0-9]{64}$/.test(rule.approvalReference) &&
    rule.activatedAt !== null && rule.activatedAt <= now && rule.suspendedAt === null &&
    !rule.appliesToReturns && !rule.appliesToReversals && rule.requireNonNegativeAmount &&
    !rule.transactionTypeKey && !rule.documentSubtypeKey && !rule.taxCategoryCode && !rule.paymentMethodCode && !rule.productCategoryCode &&
    rule.matchingConditions === null && rule.calculationSettings === null && rule.accountResolutionSettings === null
}

/** Only the local owner can extend the existing system-created payable ledger to foreign currency.
 * Existing journal lines and balances are never modified. */
export async function enablePurchasePayableCurrency(tx:Tx,actor:PurchasingActor,legalEntityId:string,ledgerId:string,now:Date):Promise<void> {
  const scope={tenantId:actor.tenantId,legalEntityId}
  const account=await tx.ledgerAccount.findFirst({where:{...scope,id:ledgerId}})
  if(!account||!validSetupAccount(account,false)||account.code!==payableCode||account.type!=='LIABILITY'||
    account.normalBalance!=='CREDIT'||!account.requiresPartyAccount||account.isSystemProtected) return conflict()
  if(account.currencyPolicy==='MULTI_CURRENCY')return
  await assertSoleOwner(tx,actor,now)
  const changed=await tx.ledgerAccount.updateMany({where:{...scope,id:account.id,version:account.version,currencyPolicy:'BASE_ONLY'},data:{
    currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:{increment:1}}})
  if(changed.count!==1)return conflict()
  await audit(tx,actor,legalEntityId,'LEDGER_ACCOUNT',account.id,{currencyPolicy:'BASE_ONLY'},{currencyPolicy:'MULTI_CURRENCY'},account.version,account.version+1)
}

export async function preparePurchaseAccounting(tx: Tx, actor: PurchasingActor, input: PurchaseAccountingSetupRequest, sensitive: boolean, now: Date): Promise<PurchaseAccountingSetupResult> {
  await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
  await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
  await assertSoleOwner(tx, actor, now)
  const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId }
  const receipt = await tx.goodsReceipt.findFirst({ where: { ...scope, branchId: input.branchId, id: input.goodsReceiptId, status: 'POSTED' },
    include: { lines: true } })
  if (!receipt || receipt.source !== 'PURCHASE_ORDER' || !receipt.purchaseOrderId || !receipt.supplierPartyId || !receipt.postedAt ||
    !receipt.lines.length || receipt.lines.length > 100 || receipt.postedLineCount !== receipt.lines.length ||
    receipt.lines.some(l => l.status !== 'POSTED' || l.condition !== 'GOOD' || l.acceptedQuantityScaled <= 0n || l.requiresLotTracking || l.requiresSerialTracking)) return conflict()
  await verifyPurchaseSupplier(tx, actor, receipt.supplierPartyId, sensitive)
  const settings = await tx.legalEntitySettings.findFirst({ where: scope })
  if (!settings || !isPurchaseCurrency(settings.functionalCurrencyCode) ||
    receipt.lines.some(l => l.currencyCode !== receipt.lines[0].currencyCode)) return conflict()
  const baseCurrencyCode = settings.functionalCurrencyCode
  const currencyCode = receipt.lines[0].currencyCode
  if (await tx.currency.count({ where: { code: {in:[currencyCode,baseCurrencyCode]}, status: 'ACTIVE', minorUnits: { gte: 0, lte: 6 } } }) !== new Set([currencyCode,baseCurrencyCode]).size) return conflict()
  const actions: PurchaseAccountingSetupAction[] = []
  const years = await tx.fiscalYear.findMany({ where: { ...scope, startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  if (years.length > 1) return conflict()
  const fiscal = years[0]
  let startsAt: Date, endsAt: Date, zone: string, fiscalCode: string
  if (fiscal) {
    if (!['DRAFT','OPEN'].includes(fiscal.status) || fiscal.closedAt || fiscal.lockedAt || fiscal.closingStartedAt ||
      (fiscal.status === 'OPEN' && !fiscal.openedAt)) return conflict()
    startsAt = fiscal.startsAt; endsAt = fiscal.endsAt; zone = fiscal.timeZone; fiscalCode = fiscal.code
    if (fiscal.status === 'DRAFT') actions.push('OPEN_FISCAL_YEAR')
  } else {
    if (settings.fiscalCalendarType !== 'GREGORIAN') return conflict()
    zone = settings.defaultTimeZone
    const [year] = localParts(now, zone)
    const candidate = fiscalBoundary(year, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone)
    const startYear = candidate > now ? year - 1 : year
    startsAt = fiscalBoundary(startYear, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone)
    endsAt = fiscalBoundary(startYear + 1, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone)
    fiscalCode = `FY-${startYear}`
    actions.push('CREATE_FISCAL_YEAR')
  }
  if (await tx.fiscalYear.findFirst({ where: { ...scope, ...(fiscal ? { id: { not: fiscal.id } } : {}),
    OR: [{ startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, { code: fiscalCode }] }, select: { id: true } })) return conflict()
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  if (periods.length > 1) return conflict()
  const period = periods[0]
  if (period) {
    if (!fiscal || period.fiscalYearId !== fiscal.id || period.type !== 'REGULAR' || period.baseCurrencyCode !== baseCurrencyCode ||
      period.startsAt < startsAt || period.endsAt > endsAt || !['PLANNED','OPEN'].includes(period.status) || period.closedAt || period.lockedAt || period.softClosedAt) return conflict()
    if (period.status !== 'OPEN' || !period.allowAutomaticPosting) {
      if (period.isSystemProtected || period.expectedEntryCount !== 0n || period.postedEntryCount !== 0n || period.lastJournalEntryId ||
        (period.status === 'PLANNED' && (period.openedAt || period.allowManualPosting || period.allowAutomaticPosting)) ||
        (period.status === 'OPEN' && (!period.openedAt || !period.openedById)) ||
        await tx.journalEntry.findFirst({ where: { ...scope, accountingPeriodId: period.id }, select: { id: true } })) return conflict()
      actions.push('ENABLE_PERIOD')
    } else if (!period.openedAt || !period.openedById || period.openedAt > now || fiscal.status !== 'OPEN') return conflict()
    if (await tx.accountingPeriod.findFirst({ where: { ...scope, id: { not: period.id }, startsAt: { lt: period.endsAt }, endsAt: { gt: period.startsAt } }, select: { id: true } })) return conflict()
  } else {
    if (await tx.accountingPeriod.findFirst({ where: { ...scope, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { id: true } })) return conflict()
    actions.push('CREATE_PERIOD')
  }
  const accounts: LedgerAccount[] = await tx.ledgerAccount.findMany({ where: { ...scope, code: { in: [inventoryCode, payableCode, taxCode] } }, take: 4, orderBy: { code: 'asc' } })
  const debit = accounts.find(a => a.code === inventoryCode), credit = accounts.find(a => a.code === payableCode), taxAccount = accounts.find(a => a.code === taxCode)
  if (!debit) {
    // An initial party opening may legitimately precede the first purchase.
    // Permit creation of only the missing purchase ledgers if the existing
    // chart consists solely of the known opening control/equity ledgers.
    if (taxAccount || accounts.length !== (credit ? 1 : 0) ||
      (credit && (credit.type !== 'LIABILITY' || credit.normalBalance !== 'CREDIT' ||
        !credit.requiresPartyAccount || !validSetupAccount(credit, false)))) return conflict()
    if (await tx.journalEntry.count({where:{...scope,sourceType:{not:'PARTY_OPENING'}}}) ||
      await tx.ledgerAccount.count({where:{...scope,NOT:{OR:[
        {code:'SAL-AR',sourceKey:'METABASE:SALES_ACCOUNTING_V1'},
        {code:payableCode,sourceKey:setupKey},
        {code:'OPN-EQUITY',sourceKey:'METABASE:OPENING_ACCOUNTING_V1'},
        {sourceKey:'METABASE:PARTY_OPENING_FX_V1',OR:[{code:{startsWith:'SAL-AR-'}},{code:{startsWith:'PUR-AP-'}}]}
      ]}}})) return conflict()
    actions.push('CREATE_LEDGER_ACCOUNTS')
  } else if (!credit || accounts.length !== (taxAccount ? 3 : 2) || debit.type !== 'ASSET' || debit.normalBalance !== 'DEBIT' || debit.requiresPartyAccount ||
    credit.type !== 'LIABILITY' || credit.normalBalance !== 'CREDIT' || !credit.requiresPartyAccount ||
    !validSetupAccount(debit, false) || !validSetupAccount(credit, false) || (taxAccount && !validSetupAccount(taxAccount, true))) return conflict()
  const rules: PostingRule[] = await tx.postingRule.findMany({ where: { ...scope, NOT: { ruleSetKey: ruleSet, ruleCode: laborRuleCode, postingPurpose: laborPurpose, lineNumber: 4 }, OR: [
    { sourceType: 'PURCHASE_INVOICE' }, { ruleSetKey: ruleSet }, { ruleCode: { in: ['PUR-INV-DR', 'PUR-AP-CR', taxRuleCode] } }
  ] }, take: 6, orderBy: [{ ruleVersion: 'asc' }, { lineNumber: 'asc' }] })
  const v1 = rules.filter(r => r.ruleVersion === 1)
  const v2 = rules.filter(r => r.ruleVersion === 2)
  const existingTax = v2.length > 0
  const enableTax = input.enableRecoverableTax === true
  if (!rules.length) {
    if (taxAccount) return conflict()
    if (enableTax) actions.push('CREATE_TAX_ACCOUNT', 'ENABLE_TAX_RULES')
    else actions.push('CREATE_RULES')
  } else {
    if (!debit || !credit || rules.length !== v1.length + v2.length) return conflict()
    if (existingTax) {
      if (!taxAccount || v2.length !== 3 || (v1.length !== 0 && v1.length !== 2) ||
        !validSetupRule(v2[0], 2, 1, debit.id, now, false) || !validSetupRule(v2[1], 2, 2, credit.id, now, false) ||
        !validSetupRule(v2[2], 2, 3, taxAccount.id, now, false)) return conflict()
      if (v1.length && (!validSetupRule(v1[0], 1, 1, debit.id, now, true) || !validSetupRule(v1[1], 1, 2, credit.id, now, true) ||
        v1.some(r => r.effectiveUntil?.getTime() !== v2[0].effectiveFrom.getTime()))) return conflict()
    } else {
      if (taxAccount || v1.length !== 2 || !validSetupRule(v1[0], 1, 1, debit.id, now, false) ||
        !validSetupRule(v1[1], 1, 2, credit.id, now, false)) return conflict()
      if (enableTax) actions.push('CREATE_TAX_ACCOUNT', 'ENABLE_TAX_RULES')
    }
  }
  const payable = await tx.partyAccount.findFirst({ where: { ...scope, partyId: receipt.supplierPartyId, currencyCode, accountType: 'PAYABLE' } })
  if (!payable) actions.push('CREATE_PAYABLE')
  else {
    if (payable.status !== 'ACTIVE' || payable.archivedAt || payable.requireCreditApproval || (payable.ledgerAccountId !== null && payable.ledgerAccountId !== credit?.id)) return conflict()
    if (!payable.ledgerAccountId) {
      if (payable.isSystemProtected || payable.openingBalanceMinor !== 0n || payable.openingBalanceReference || payable.lastActivityAt || payable.lastReconciledAt ||
        await tx.journalLine.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } }) ||
        await tx.payment.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } }) ||
        await tx.paymentAllocation.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } }) ||
        await tx.refund.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } }) ||
        await tx.partyBalanceSnapshot.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } }) ||
        await tx.partyStatementSnapshot.findFirst({ where: { ...scope, partyAccountId: payable.id }, select: { id: true } })) return conflict()
      actions.push('LINK_PAYABLE')
    }
  }
  const fingerprint = hash([scope, actor.userId, actor.deviceId, input.branchId, receipt.id, receipt.version, receipt.supplierPartyId,
    settings.id, baseCurrencyCode,currencyCode, fiscalCode, startsAt, endsAt, zone, fiscal ?? null, period ?? null, accounts, rules, payable ?? null, enableTax, actions])
  const result = { legalEntityId: input.legalEntityId, branchId: input.branchId, goodsReceiptId: input.goodsReceiptId,
    fingerprint, actions, recoverableTaxEnabled: existingTax || enableTax, currencyCode, startsAt: (period?.startsAt ?? startsAt).toISOString(), endsAt: (period?.endsAt ?? endsAt).toISOString(), timeZone: zone, applied: input.action === 'APPLY' }
  if (input.action === 'PREVIEW') return result
  if (input.confirmed !== true || input.fingerprint !== fingerprint) return conflict()
  const actorFields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  const log = (type: string, id: string, before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject, version: number | null) =>
    audit(tx, actor, scope.legalEntityId, type, id, before, after, version, (version ?? 0) + 1)
  let fiscalId = fiscal?.id
  if (!fiscal) {
    const row = await tx.fiscalYear.create({ data: { ...scope, code: fiscalCode, name: fiscalCode, calendarType: 'GREGORIAN', timeZone: zone,
      startsAt, endsAt, status: 'OPEN', openedAt: now }, select: { id: true } })
    fiscalId = row.id
    await log('FISCAL_YEAR', row.id, null, { code: fiscalCode, status: 'OPEN', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), timeZone: zone }, null)
  } else if (fiscal.status === 'DRAFT') {
    const changed = await tx.fiscalYear.updateMany({ where: { ...scope, id: fiscal.id, version: fiscal.version, status: 'DRAFT' }, data: { status: 'OPEN', openedAt: now, version: { increment: 1 } } })
    if (changed.count !== 1) return conflict()
    await log('FISCAL_YEAR', fiscal.id, { status: 'DRAFT' }, { status: 'OPEN' }, fiscal.version)
  }
  if (!fiscalId) return conflict()
  if (!period) {
    const periodCode = `${fiscalCode}-01`
    const row = await tx.accountingPeriod.create({ data: { ...scope, ...actorFields, fiscalYearId: fiscalId, baseCurrencyCode,
      periodCode, name: periodCode, periodNumber: 1, type: 'REGULAR', status: 'OPEN', startsAt, endsAt,
      allowManualPosting: false, allowAutomaticPosting: true, allowBackdatedPosting: false, openedAt: now, openedById: actor.userId }, select: { id: true } })
    await log('ACCOUNTING_PERIOD', row.id, null, { status: 'OPEN', allowAutomaticPosting: true, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), currencyCode:baseCurrencyCode }, null)
  } else if (actions.includes('ENABLE_PERIOD')) {
    const changed = await tx.accountingPeriod.updateMany({ where: { ...scope, id: period.id, version: period.version, status: period.status },
      data: { status: 'OPEN', allowAutomaticPosting: true, ...(period.status === 'PLANNED' ? { openedAt: now, openedById: actor.userId } : {}), updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) return conflict()
    await log('ACCOUNTING_PERIOD', period.id, { status: period.status, allowAutomaticPosting: period.allowAutomaticPosting }, { status: 'OPEN', allowAutomaticPosting: true }, period.version)
  }
  let debitId = debit?.id, creditId = credit?.id
  if (actions.includes('CREATE_LEDGER_ACCOUNTS')) {
    for (const side of ['DEBIT','CREDIT'] as const) {
      const isDebit = side === 'DEBIT', code = isDebit ? inventoryCode : payableCode, name = isDebit ? 'Inventory assets' : 'Trade payables'
      if (isDebit ? debitId : creditId) continue
      const row = await tx.ledgerAccount.create({ data: { ...scope, ...actorFields, code, name, normalizedName: name.toLowerCase(),
        type: isDebit ? 'ASSET' : 'LIABILITY', normalBalance: side, currencyPolicy: isDebit?'BASE_ONLY':'MULTI_CURRENCY', status: 'ACTIVE', activatedAt: now,
        isPostable: true, allowManualPosting: false, allowAutomaticPosting: true, requiresPartyAccount: !isDebit, sourceKey: setupKey }, select: { id: true } })
      if (isDebit) debitId = row.id; else creditId = row.id
      await log('LEDGER_ACCOUNT', row.id, null, { code, status: 'ACTIVE', normalBalance: side, allowAutomaticPosting: true, requiresPartyAccount: !isDebit }, null)
    }
  }
  if (!debitId || !creditId) return conflict()
  if(currencyCode!==baseCurrencyCode&&credit?.currencyPolicy==='BASE_ONLY')await enablePurchasePayableCurrency(tx,actor,scope.legalEntityId,creditId,now)
  let taxId = taxAccount?.id
  if (actions.includes('CREATE_TAX_ACCOUNT')) {
    const name = 'Recoverable purchase tax'
    const row = await tx.ledgerAccount.create({ data: { ...scope, ...actorFields, code: taxCode, name, normalizedName: name.toLowerCase(),
      type: 'ASSET', normalBalance: 'DEBIT', currencyPolicy: 'BASE_ONLY', status: 'ACTIVE', activatedAt: now,
      isPostable: true, allowManualPosting: false, allowAutomaticPosting: true, requiresPartyAccount: false, isTaxAccount: true, sourceKey: setupKey }, select: { id: true } })
    taxId = row.id
    await log('LEDGER_ACCOUNT', row.id, null, { code: taxCode, status: 'ACTIVE', type: 'ASSET', normalBalance: 'DEBIT', isTaxAccount: true,
      allowAutomaticPosting: true, requiresPartyAccount: false }, null)
  }
  const createTaxRules = actions.includes('ENABLE_TAX_RULES')
  if (createTaxRules || actions.includes('CREATE_RULES')) {
    if (createTaxRules && !taxId) return conflict()
    if (createTaxRules) {
      for (const old of v1) {
        const changed = await tx.postingRule.updateMany({ where: { ...scope, id: old.id, version: old.version, status: 'ACTIVE', effectiveUntil: null },
          data: { status: 'SUPERSEDED', effectiveUntil: now, supersededAt: now, updatedById: actor.userId, version: { increment: 1 } } })
        if (changed.count !== 1) return conflict()
        await log('POSTING_RULE', old.id, { status: 'ACTIVE', effectiveUntil: null, ruleVersion: old.ruleVersion },
          { status: 'SUPERSEDED', effectiveUntil: now.toISOString(), ruleVersion: old.ruleVersion }, old.version)
      }
    }
    const ruleVersion = createTaxRules ? 2 : 1
    const specifications: readonly { ledgerAccountId: string; ruleCode: string; side: 'DEBIT' | 'CREDIT'; amountSource: 'TOTAL_AMOUNT' | 'NET_AMOUNT' | 'TAX_AMOUNT'; accountSource: 'FIXED' | 'TAX_RECOVERABLE'; requiresPartyAccount: boolean }[] = [
      { ledgerAccountId: debitId, ruleCode: 'PUR-INV-DR', side: 'DEBIT', amountSource: createTaxRules ? 'NET_AMOUNT' : 'TOTAL_AMOUNT', accountSource: 'FIXED', requiresPartyAccount: false },
      { ledgerAccountId: creditId, ruleCode: 'PUR-AP-CR', side: 'CREDIT', amountSource: 'TOTAL_AMOUNT', accountSource: 'FIXED', requiresPartyAccount: true },
      ...(createTaxRules && taxId ? [{ ledgerAccountId: taxId, ruleCode: taxRuleCode, side: 'DEBIT' as const, amountSource: 'TAX_AMOUNT' as const, accountSource: 'TAX_RECOVERABLE' as const, requiresPartyAccount: false }] : [])
    ]
    for (const [index, specification] of specifications.entries()) {
      const row = await tx.postingRule.create({ data: { ...scope, ...actorFields, ...specification, branchId: null,
        ruleSetKey: ruleSet, ruleVersion, lineNumber: index + 1, name: specification.ruleCode,
        status: 'ACTIVE', sourceType: 'PURCHASE_INVOICE', postingPurpose: 'PRIMARY', currencyBasis: 'BASE_CURRENCY', effectiveFrom: now,
        approvedById: actor.userId, approvedAt: now, activatedAt: now, approvalReference: `LOCAL_OWNER_SETUP:${fingerprint}` }, select: { id: true } })
      await log('POSTING_RULE', row.id, null, { ...specification, status: 'ACTIVE', ruleSetKey: ruleSet, ruleVersion, approvalReference: `LOCAL_OWNER_SETUP:${fingerprint}` }, null)
    }
  }
  if (!payable) {
    const row = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CASE WHEN length(ltrim(substr(accountCode, 5), '0')) > 12 THEN 999999999999 ELSE CAST(substr(accountCode, 5) AS INTEGER) END),0) AS TEXT) AS maximum FROM PartyAccount WHERE tenantId = ${scope.tenantId} AND legalEntityId = ${scope.legalEntityId} AND accountCode GLOB 'PAC-*' AND length(substr(accountCode, 5)) >= 1 AND substr(accountCode, 5) NOT GLOB '*[^0-9]*'`)
    const max = row[0]?.maximum
    if (!max || !/^\d{1,12}$/.test(max) || BigInt(max) >= 999999999999n) return conflict()
    const accountCode = `PAC-${(BigInt(max)+1n).toString().padStart(6,'0')}`
    const account = await tx.partyAccount.create({ data: { ...scope, ...actorFields, partyId: receipt.supplierPartyId, currencyCode, ledgerAccountId: creditId,
      accountCode, accountType: 'PAYABLE', status: 'ACTIVE', openingBalanceMinor: 0n, requireCreditApproval: false }, select: { id: true } })
    await log('PARTY_ACCOUNT', account.id, null, { accountCode, status: 'ACTIVE', ledgerAccountId: creditId, currencyCode }, null)
  } else if (actions.includes('LINK_PAYABLE')) {
    const changed = await tx.partyAccount.updateMany({ where: { ...scope, id: payable.id, version: payable.version, ledgerAccountId: null, status: 'ACTIVE' },
      data: { ledgerAccountId: creditId, updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) return conflict()
    await log('PARTY_ACCOUNT', payable.id, { ledgerAccountId: null }, { ledgerAccountId: creditId }, payable.version)
  }
  return result
}

/**
 * Creates the optional expense account and rule only when an authorized owner
 * explicitly posts a purchase with labor. Existing primary rules stay intact.
 */
export async function preparePurchaseLabor(tx: Tx, actor: PurchasingActor, legalEntityId: string,
  primary: PostingRule, now: Date): Promise<{ account: LedgerAccount; rule: PostingRule }> {
  await assertSoleOwner(tx, actor, now)
  const scope = { tenantId: actor.tenantId, legalEntityId }
  if (primary.ruleSetKey !== ruleSet || primary.branchId !== null ||
    (primary.ruleVersion !== 1 && primary.ruleVersion !== 2)) return conflict()
  const actorFields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  let account = await tx.ledgerAccount.findFirst({ where: { ...scope, code: laborCode } })
  if (!account) {
    const name = 'Purchase labor expense'
    account = await tx.ledgerAccount.create({ data: { ...scope, ...actorFields, code: laborCode, name,
      normalizedName: name.toLowerCase(), type: 'EXPENSE', normalBalance: 'DEBIT',
      currencyPolicy: 'BASE_ONLY', status: 'ACTIVE', activatedAt: now, isPostable: true,
      allowManualPosting: false, allowAutomaticPosting: true, requiresPartyAccount: false,
      sourceKey: laborSetupKey } })
    await audit(tx, actor, legalEntityId, 'LEDGER_ACCOUNT', account.id, null, {
      code: laborCode, type: 'EXPENSE', normalBalance: 'DEBIT', status: 'ACTIVE', sourceKey: laborSetupKey
    }, null, account.version)
  }
  if (account.sourceKey !== laborSetupKey || account.type !== 'EXPENSE' || account.normalBalance !== 'DEBIT' ||
    account.status !== 'ACTIVE' || account.archivedAt || !account.isPostable || !account.allowAutomaticPosting ||
    account.allowManualPosting || account.requiresPartyAccount || account.isCashAccount || account.isBankAccount ||
    account.isTaxAccount || account.requiresBankReconciliation || account.currencyPolicy !== 'BASE_ONLY' ||
    account.currencyCode !== null) return conflict()
  const fingerprint = hash([laborSetupKey, scope, account.id, primary.ruleSetKey, primary.ruleVersion])
  let rule = await tx.postingRule.findFirst({ where: { ...scope, ruleCode: laborRuleCode, ruleVersion: primary.ruleVersion } })
  if (!rule) {
    rule = await tx.postingRule.create({ data: { ...scope, ...actorFields, branchId: null,
      ruleSetKey: primary.ruleSetKey, ruleCode: laborRuleCode, ruleVersion: primary.ruleVersion,
      lineNumber: 4, name: 'Purchase labor expense', ledgerAccountId: account.id, status: 'ACTIVE',
      sourceType: 'PURCHASE_INVOICE', postingPurpose: laborPurpose, side: 'DEBIT', amountSource: 'FEE_AMOUNT',
      accountSource: 'FIXED', currencyBasis: 'BASE_CURRENCY', effectiveFrom: now,
      approvedById: actor.userId, approvedAt: now, activatedAt: now, approvalReference: `LOCAL_OWNER_SETUP:${fingerprint}` } })
    await audit(tx, actor, legalEntityId, 'POSTING_RULE', rule.id, null, {
      ruleCode: laborRuleCode, ruleSetKey: primary.ruleSetKey, ruleVersion: primary.ruleVersion,
      ledgerAccountId: account.id, amountSource: 'FEE_AMOUNT', side: 'DEBIT', status: 'ACTIVE'
    }, null, rule.version)
  }
  if (rule.ruleSetKey !== primary.ruleSetKey || rule.ledgerAccountId !== account.id || rule.branchId !== null ||
    rule.lineNumber !== 4 || rule.sourceType !== 'PURCHASE_INVOICE' || rule.postingPurpose !== laborPurpose ||
    rule.status !== 'ACTIVE' || rule.archivedAt || rule.suspendedAt || rule.supersededAt ||
    rule.effectiveFrom > now || rule.effectiveUntil !== null || !rule.approvedAt || rule.approvedAt > now ||
    !rule.activatedAt || rule.activatedAt > now || !rule.approvedById ||
    rule.approvalReference !== `LOCAL_OWNER_SETUP:${fingerprint}` || rule.side !== 'DEBIT' ||
    rule.amountSource !== 'FEE_AMOUNT' || rule.accountSource !== 'FIXED' || rule.currencyBasis !== 'BASE_CURRENCY' ||
    rule.requiresPartyAccount || rule.appliesToReturns || rule.appliesToReversals || !rule.requireNonNegativeAmount ||
    rule.transactionTypeKey || rule.documentSubtypeKey || rule.taxCategoryCode || rule.paymentMethodCode ||
    rule.productCategoryCode || rule.matchingConditions !== null || rule.calculationSettings !== null ||
    rule.accountResolutionSettings !== null) return conflict()
  return { account, rule }
}

export async function setupPurchaseAccounting(context: RpcContext, input: PurchaseAccountingSetupRequest): Promise<PurchaseAccountingSetupResult> {
  if (!isPurchaseAccountingSetupRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_MANAGE, input.legalEntityId, input.branchId)
  const authorities = await Promise.all([
    authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_LOCAL, input.legalEntityId, input.branchId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, input.legalEntityId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.PERIODS_MANAGE, input.legalEntityId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, input.legalEntityId),
    authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
  ])
  const same = (a: PurchasingActor) => a.tenantId === actor.tenantId && a.userId === actor.userId && a.membershipId === actor.membershipId && a.deviceId === actor.deviceId && a.sessionId === actor.sessionId
  if (!authorities.every(same)) return denied()
  let sensitive = false
  try {
    const [view, manage] = await Promise.all([authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW), authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)])
    sensitive = same(view) && same(manage)
  } catch (e: unknown) { if (!(e instanceof RpcFault) || e.code !== 'ACCESS_DENIED') throw e }
  const db = await connectDatabase()
  try { return await db.$transaction(tx => preparePurchaseAccounting(tx, actor, input, sensitive, new Date()),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }) }
  catch (e: unknown) { return accountingFailure(e) }
}
