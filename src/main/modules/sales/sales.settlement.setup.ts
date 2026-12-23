import { ledgerSupportsCurrency } from './sales.exchange-rate.service'
// src/main/modules/sales/sales.settlement.setup.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { LedgerAccount, PaymentMethod } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, accountingFailure } from '../accounting/accounting.access'
import { authorizePaymentMethodManage } from '../payments/payments.access'
import { appendPaymentAudit } from '../payments/payments.audit'
import { authorize, requireScope, loadInvoice, configuration } from './sales.settlement.service'
import type { SalesReceiptCreditReader } from './sales.settlement.service'
import type { SalesActor } from './sales.permission-definitions'
import { isSalesSettlementScope } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import type { SalesSettlementScope } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { isSalesSettlementSetupApply } from '../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import type { SalesSettlementSetupApply, SalesSettlementSetupResult, SalesSettlementSetupAction, SalesSettlementSetupBlocker } from '../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
type Tx = Prisma.TransactionClient
const cashCode = 'SAL-CASH', methodCode = 'SAL-CASH'
const conflict = (): never => { throw new RpcFault('CONFLICT') }
const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value, (_, item: unknown) => typeof item === 'bigint' ? item.toString() : item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))) : item)).digest('hex')
async function audit(tx: Tx, actor: SalesActor, legalEntityId: string, resourceType: string, id: string,
  before: Prisma.InputJsonObject | null, after: Prisma.InputJsonObject, beforeVersion: number | null, version: number): Promise<void> {
  const chainKey = `accounting.sales-receipt-setup.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey }, orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) return conflict()
  const eventId = randomUUID(), occurredAt = new Date(), originNodeKey = `desktop:${actor.deviceId}`
  const changedFieldsSnapshot = { names: Object.keys(after).filter(k => before === null || before[k] !== after[k]).sort() }
  const actionCode = 'SALES_RECEIPT_SETUP'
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
    redactionPolicyKey: 'accounting.sales-receipt-setup.v1', payloadRedacted: true, payloadOmitted: false, originNodeKey,
    originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'accounting.sales-receipt-setup.v1', postingPerformed: false }, occurredAt }, select: { id: true } })
}


function usable(a: LedgerAccount, currency: string, base: string): boolean {
  return a.status === 'ACTIVE' && a.archivedAt === null && a.isPostable && a.allowAutomaticPosting && a.version < 2147483647 && !a.isBankAccount && !a.isTaxAccount && !a.requiresBankReconciliation && ledgerSupportsCurrency(a,currency,base) && a.type === 'ASSET' && a.normalBalance === 'DEBIT'
}
function validMethod(m: PaymentMethod): boolean {
  return m.status === 'ACTIVE' && m.archivedAt === null && m.type === 'CASH' && m.allowReceipts && !m.requiresReferenceNumber && !m.requiresBankAccount && !m.requiresCashDrawer && !m.requiresPosSession && !m.requiresApproval && !m.requiresClearance && !m.requiresExternalConfirmation && !m.isElectronic && !m.allowOfflineCapture && !m.integrationKey && !m.providerCode
}
export async function prepareSalesReceiptSetup(tx: Tx, actor: SalesActor, q: SalesSettlementScope | SalesSettlementSetupApply, now: Date, readVerifiedCredits?: SalesReceiptCreditReader): Promise<SalesSettlementSetupResult> {
  const apply = 'fingerprint' in q
  if (apply ? !isSalesSettlementSetupApply(q) : !isSalesSettlementScope(q)) throw new RpcFault('INVALID_PAYLOAD')
  await requireScope(tx,actor,q)
  const s = await loadInvoice(tx,actor,q,readVerifiedCredits)
  const {scope,branch,currencyCode,account} = s
  const ids = { legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:q.invoiceId }
  const blocked = (blocker:SalesSettlementSetupBlocker): SalesSettlementSetupResult => ({...ids,currencyCode,status:'BLOCKED',actions:[],blocker,fingerprint:null,cashAccountCode:null,paymentMethodCode:null})
  if (s.outstanding <= 0n) return blocked('NO_OUTSTANDING')
  const current = await configuration(tx,s,now)
  if (current.blocker === null) return {...ids,currencyCode,status:'READY',actions:[],blocker:null,fingerprint:hash(['sales-receipt-ready',current.fingerprint]),cashAccountCode:current.cash.code,paymentMethodCode:current.method.code}
  if(current.blocker==='CASH_ACCOUNT_NOT_READY'&&currencyCode!==s.baseCurrencyCode){
    const legacy=await tx.ledgerAccount.findFirst({where:{...scope,code:cashCode,sourceKey:'METABASE:SALES_RECEIPT_SETUP_V1',currencyPolicy:'BASE_ONLY',currencyCode:null,archivedAt:null,status:'ACTIVE'}})
    if(!legacy||!legacy.isCashAccount||legacy.requiresPartyAccount||!usable(legacy,s.baseCurrencyCode,s.baseCurrencyCode))return blocked('CASH_ACCOUNT_CONFLICT')
    const rules=await tx.postingRule.findMany({where:{...scope,sourceType:'PAYMENT',documentSubtypeKey:'SALES_RECEIPT',status:'ACTIVE',AND:[{OR:[{branchId:null},{branchId:branch.branchId}]},{OR:[{effectiveUntil:null},{effectiveUntil:{gt:now}}]}]},take:3})
    const dr=rules.find(r=>r.side==='DEBIT'),cr=rules.find(r=>r.side==='CREDIT')
    if(rules.length!==2||!dr||!cr||dr.ledgerAccountId!==legacy.id||cr.ledgerAccountId!==account.ledgerAccountId||!dr.paymentMethodCode)return blocked('RULE_CONFLICT')
    const fingerprint=hash(['expand-sales-cash-v1',ids,actor.userId,legacy.id,legacy.version,account.id,account.version,dr.id,dr.version,cr.id,cr.version])
    const result:SalesSettlementSetupResult={...ids,currencyCode,status:apply?'APPLIED':'PREVIEW',actions:['EXPAND_CASH_CURRENCY'],blocker:null,fingerprint,cashAccountCode:legacy.code,paymentMethodCode:dr.paymentMethodCode}
    if(!apply)return result
    if(q.fingerprint!==fingerprint||q.confirmed!==true)return conflict()
    const changed=await tx.ledgerAccount.updateMany({where:{...scope,id:legacy.id,version:legacy.version,currencyPolicy:'BASE_ONLY'},data:{currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:{increment:1}}})
    if(changed.count!==1)return conflict()
    await audit(tx,actor,q.legalEntityId,'LEDGER_ACCOUNT',legacy.id,{currencyPolicy:'BASE_ONLY'},{currencyPolicy:'MULTI_CURRENCY'},legacy.version,legacy.version+1)
    if((await configuration(tx,s,now)).blocker!==null)return conflict()
    return result
  }
  if (current.blocker === 'PERIOD_NOT_READY') return blocked('PERIOD_NOT_READY')
  if (current.blocker !== 'RULES_NOT_READY') return blocked(current.blocker === 'PAYMENT_METHOD_NOT_READY' ? 'PAYMENT_METHOD_CONFLICT' : 'CASH_ACCOUNT_CONFLICT')
  const [existingRules,cashRows,methods,preferredMethod,receivable,periods] = await Promise.all([
    tx.postingRule.count({where:{...scope,sourceType:'PAYMENT',postingPurpose:'PRIMARY',status:{in:['DRAFT','ACTIVE','SUSPENDED']},AND:[{OR:[{branchId:null},{branchId:branch.branchId}]},{documentSubtypeKey:'SALES_RECEIPT'}]}}),
    tx.ledgerAccount.findMany({where:{...scope,archivedAt:null,OR:[{isCashAccount:true,OR:[...(currencyCode===s.baseCurrencyCode?[{currencyPolicy:"BASE_ONLY" as const}]:[]),{currencyPolicy:"MULTI_CURRENCY"},{currencyPolicy:"SPECIFIC_CURRENCY",currencyCode}]},{code:cashCode}]},take:2}),
    tx.paymentMethod.findMany({where:{tenantId:scope.tenantId,archivedAt:null,OR:[{type:'CASH',allowReceipts:true},{code:methodCode}]},take:2}),
    tx.paymentMethod.findFirst({where:{tenantId:scope.tenantId,code:'PTY-CASH',archivedAt:null}}),
    tx.ledgerAccount.findFirst({where:{...scope,id:account.ledgerAccountId ?? ''}}),
    tx.accountingPeriod.findMany({where:{...scope,status:'OPEN',startsAt:{lte:now},endsAt:{gt:now}},take:2})
  ])
  if (existingRules) return blocked('RULE_CONFLICT')
  if (!receivable || !usable(receivable,currencyCode,s.baseCurrencyCode) || !receivable.requiresPartyAccount || receivable.isCashAccount) return blocked('RECEIVABLE_CONFLICT')
  if (periods.length !== 1) return blocked('PERIOD_NOT_READY')
  const cash = cashRows[0], method = preferredMethod??methods[0]
  if (cashRows.length > 1 || (cash && (!usable(cash,currencyCode,s.baseCurrencyCode) || !cash.isCashAccount || cash.requiresPartyAccount || cash.id === receivable.id))) return blocked('CASH_ACCOUNT_CONFLICT')
  if ((methods.length > 1 && method?.code!=='PTY-CASH') || (method && !validMethod(method))) return blocked('PAYMENT_METHOD_CONFLICT')
  if (!cash && await tx.ledgerAccount.count({where:{...scope,code:cashCode}})) return blocked('CASH_ACCOUNT_CONFLICT')
  if (!method && await tx.paymentMethod.count({where:{tenantId:scope.tenantId,code:methodCode}})) return blocked('PAYMENT_METHOD_CONFLICT')
  const branchKey = hash([q.branchId]).slice(0,24).toUpperCase(), ruleSetKey = `SAL-RCT-${branchKey}`, drCode = `SAL-RCT-DR-${branchKey}`, crCode = `SAL-RCT-CR-${branchKey}`
  if (await tx.postingRule.count({where:{...scope,OR:[{ruleSetKey},{ruleCode:{in:[drCode,crCode]}}]}})) return blocked('RULE_CONFLICT')
  const actions: SalesSettlementSetupAction[] = []
  if (!cash) actions.push('CREATE_CASH_ACCOUNT')
  if (!method) actions.push('CREATE_RECEIPT_METHOD')
  actions.push('CREATE_RECEIPT_RULES')
  const fingerprint = hash(['sales-receipt-setup-v1',actor.tenantId,actor.userId,actor.membershipId,actor.deviceId,ids,s.invoice.version,currencyCode,s.outstanding.toString(),s.paid.toString(),s.credited.toString(),account.id,account.version,receivable.id,receivable.version,periods[0].id,periods[0].version,cash?.id ?? null,cash?.version ?? null,method?.id ?? null,method?.version ?? null,actions])
  const result:SalesSettlementSetupResult = {...ids,currencyCode,status:apply?'APPLIED':'PREVIEW',actions,blocker:null,fingerprint,cashAccountCode:cash?.code ?? cashCode,paymentMethodCode:method?.code ?? methodCode}
  if (!apply) return result
  if (q.fingerprint !== fingerprint || q.confirmed !== true) return conflict()
  const fields = {createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  let cashId = cash?.id
  if (!cash) {
    const row = await tx.ledgerAccount.create({data:{...scope,...fields,code:cashCode,name:'Sales cash',normalizedName:'sales cash',type:'ASSET',normalBalance:'DEBIT',currencyPolicy:'MULTI_CURRENCY',status:'ACTIVE',activatedAt:now,isPostable:true,allowManualPosting:false,allowAutomaticPosting:true,requiresPartyAccount:false,allowNegativeBalance:false,isCashAccount:true,sourceKey:'METABASE:SALES_RECEIPT_SETUP_V1'}})
    cashId=row.id
    await audit(tx,actor,q.legalEntityId,'LEDGER_ACCOUNT',row.id,null,{code:row.code,status:row.status,isCashAccount:true},null,row.version)
  }
  let selectedMethod = method?.code
  if (!method) {
    const row = await tx.paymentMethod.create({data:{tenantId:scope.tenantId,...fields,code:methodCode,name:'Sales cash receipt',normalizedName:'sales cash receipt',type:'CASH',status:'ACTIVE',activatedAt:now,isDefault:false,isSystemProtected:false,allowReceipts:true,allowDisbursements:false,allowRefunds:false,allowOfflineCapture:false,allowPartialPayment:true,isCashEquivalent:true,isElectronic:false}})
    selectedMethod=row.code
    await appendPaymentAudit(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,actionCode:'PAYMENT_METHOD_CREATE',resourceType:'PAYMENT_METHOD',resourceId:row.id,beforeVersion:null,afterVersion:row.version,beforeStatus:null,afterStatus:row.status,fields:['code','name','type','status','allowReceipts']})
  }
  if (!cashId || !selectedMethod) return conflict()
  const specs: readonly {ledgerAccountId:string;ruleCode:string;side:'DEBIT'|'CREDIT';requiresPartyAccount:boolean}[] = [{ledgerAccountId:cashId,ruleCode:drCode,side:'DEBIT',requiresPartyAccount:false},{ledgerAccountId:receivable.id,ruleCode:crCode,side:'CREDIT',requiresPartyAccount:true}]
  for (const [i,spec] of specs.entries()) {
    const row = await tx.postingRule.create({data:{...branch,...fields,...spec,ruleSetKey,ruleVersion:1,lineNumber:i+1,name:spec.ruleCode,status:'ACTIVE',sourceType:'PAYMENT',postingPurpose:'PRIMARY',documentSubtypeKey:'SALES_RECEIPT',paymentMethodCode:selectedMethod,amountSource:'PAYMENT_AMOUNT',accountSource:'FIXED',currencyBasis:'BASE_CURRENCY',effectiveFrom:now,approvedById:actor.userId,approvedAt:now,activatedAt:now,approvalReference:`LOCAL_OWNER_RECEIPT_SETUP:${fingerprint}`}})
    await audit(tx,actor,q.legalEntityId,'POSTING_RULE',row.id,null,{...spec,ruleSetKey,status:row.status,branchId:q.branchId,paymentMethodCode:selectedMethod},null,row.version)
  }
  const checked = await configuration(tx,s,now)
  if (checked.blocker !== null || checked.cash.id !== cashId || checked.method.code !== selectedMethod) return conflict()
  return result
}
export async function setupSalesReceipt(context:RpcContext,q:SalesSettlementScope | SalesSettlementSetupApply,readVerifiedCredits?:SalesReceiptCreditReader):Promise<SalesSettlementSetupResult> {
  if (!isSalesSettlementScope(q) && !isSalesSettlementSetupApply(q)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorize(context,q)
  const authorities = await Promise.all([authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,q.legalEntityId),authorizePaymentMethodManage(context)])
  if (authorities.some(a=>a.tenantId!==actor.tenantId || a.userId!==actor.userId || a.membershipId!==actor.membershipId || a.deviceId!==actor.deviceId || a.sessionId!==actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  const db=await connectDatabase()
  try { return await db.$transaction(tx=>prepareSalesReceiptSetup(tx,actor,q,new Date(),readVerifiedCredits),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000}) } catch(error:unknown) { return accountingFailure(error) }
}
