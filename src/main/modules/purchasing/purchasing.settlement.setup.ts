import { ledgerSupportsCurrency } from './purchasing.exchange-rate.service'
// src/main/modules/purchasing/purchasing.settlement.setup.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { LedgerAccount, PaymentMethod } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorizePaymentMethodManage } from '../payments/payments.access'
import { appendPaymentAudit } from '../payments/payments.audit'
import { authorize, requireScope, loadInvoice, configuration, purchasePaymentSubtype } from './purchasing.settlement.service'
import { audit } from './purchasing.invoices.accounting-setup'
import { mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { isPurchaseSettlementSetupRequest } from '../../../shared/contracts/purchase-settlement'
import type { PurchaseSettlementSetupRequest, PurchaseSettlementSetupResult, PurchaseSettlementSetupAction } from '../../../shared/contracts/purchase-settlement'

type Tx = Prisma.TransactionClient
const methodCode = 'PUR-CASH'
const methodName = 'Purchase cash payment'
const fail = (): never => { throw new RpcFault('CONFLICT') }
const hash = (v: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(v)).digest('hex')

function validLedger(a: LedgerAccount, currency: string,base:string): boolean {
  return a.status === 'ACTIVE' && a.archivedAt === null && a.isPostable && a.allowAutomaticPosting &&
    !a.isBankAccount && !a.isTaxAccount && !a.requiresBankReconciliation &&
    ledgerSupportsCurrency(a,currency,base)
}
function validCash(a: LedgerAccount, currency: string,base:string): boolean {
  return validLedger(a,currency,base) && a.type === 'ASSET' && a.normalBalance === 'DEBIT' && a.isCashAccount && !a.requiresPartyAccount
}
function validMethod(m: PaymentMethod): boolean {
  return m.status === 'ACTIVE' && m.archivedAt === null && m.type === 'CASH' && m.allowDisbursements &&
    !m.requiresReferenceNumber && !m.requiresBankAccount && !m.requiresCashDrawer && !m.requiresPosSession &&
    !m.requiresApproval && !m.requiresClearance && !m.requiresExternalConfirmation && !m.isElectronic &&
    !m.integrationKey && !m.providerCode
}

export async function prepareSettlement(tx: Tx, actor: PurchasingActor, q: PurchaseSettlementSetupRequest, now: Date): Promise<PurchaseSettlementSetupResult> {
  await requireScope(tx,actor,q)
  const s = await loadInvoice(tx,actor,q)
  if (s.outstanding <= 0n) return fail()
  const { scope, branch, currencyCode,baseCurrencyCode, account } = s
  const subtype=purchasePaymentSubtype(currencyCode)
  const cashCode=currencyCode===baseCurrencyCode?'PTY-CASH':`PTY-CASH-${currencyCode}`
  const cashName=currencyCode===baseCurrencyCode?'Cash':`Cash ${currencyCode}`
  const current = await configuration(tx,s,now,false)
  const actions: PurchaseSettlementSetupAction[] = []
  const ids = { legalEntityId: q.legalEntityId, branchId: q.branchId, invoiceId: q.invoiceId }
  if (current.blocker === null) {
    if (q.action === 'APPLY') return fail()
    return { ...ids,currencyCode,cashAccountCode: current.cash.code,cashAccountName: current.cash.name,
      paymentMethodCode: current.method.code,paymentMethodName: current.method.name,payableAccountCode: current.debit.code,
      actions,fingerprint: hash(['purchase-settlement-setup-ready',current.fingerprint]),applied:false }
  }
  if (current.blocker !== 'RULES_NOT_READY') return fail()
  const ruleScope={...scope,sourceType:'PAYMENT' as const,postingPurpose:'PRIMARY' as const,
    status:{in:['DRAFT','ACTIVE','SUSPENDED'] as ('DRAFT'|'ACTIVE'|'SUSPENDED')[]},
    OR:[{branchId:null},{branchId:branch.branchId}]}
  const [existingRules, legacyRules, cashRows, methods, debit] = await Promise.all([
    tx.postingRule.count({where:{...ruleScope,documentSubtypeKey:subtype}}),
    tx.postingRule.findMany({where:{...ruleScope,AND:[{OR:[{documentSubtypeKey:null},{documentSubtypeKey:'PURCHASE_DISBURSEMENT'}]}]},take:3}),
    tx.ledgerAccount.findMany({where:{...scope,isCashAccount:true,archivedAt:null,OR:[
      {currencyPolicy:'MULTI_CURRENCY'},{currencyPolicy:'SPECIFIC_CURRENCY',currencyCode},
      ...(currencyCode===baseCurrencyCode?[{currencyPolicy:'BASE_ONLY' as const}]:[])]},take:2}),
    tx.paymentMethod.findMany({where:{tenantId:scope.tenantId,OR:[{type:'CASH',allowDisbursements:true},{code:methodCode}],archivedAt:null},take:3}),
    tx.ledgerAccount.findFirst({where:{...scope,id:account.ledgerAccountId??''}})
  ])
  if(existingRules||cashRows.length>1||methods.length>2||(methods.length>1&&!methods.some(m=>m.code==='PTY-CASH'))||
    !debit||!validLedger(debit,currencyCode,baseCurrencyCode)||debit.type!=='LIABILITY'||debit.normalBalance!=='CREDIT'||debit.isCashAccount||!debit.requiresPartyAccount)return fail()
  // An earlier fixed cash rule can legitimately serve a different currency.
  // Keep it intact; only extend with an independent currency-specific pair if
  // the old pair is a known, active, locally approved purchase setup.
  if(legacyRules.length){
    const dr=legacyRules.find(r=>r.side==='DEBIT'),cr=legacyRules.find(r=>r.side==='CREDIT')
    if(legacyRules.length!==2||!dr||!cr||dr.ledgerAccountId!==debit.id||!cr.ledgerAccountId||
      !dr.ruleSetKey.startsWith('PUR-PAY-')||dr.ruleSetKey!==cr.ruleSetKey||dr.ruleVersion!==cr.ruleVersion||
      legacyRules.some(r=>r.branchId!==branch.branchId||r.status!=='ACTIVE'||r.archivedAt||r.effectiveFrom>now||
        r.effectiveUntil!==null||r.documentSubtypeKey!=='PURCHASE_DISBURSEMENT'||!r.approvedAt||r.approvedAt>now||
        !r.activatedAt||r.activatedAt>now||!r.approvedById||!r.approvalReference?.startsWith('LOCAL_OWNER_PAYMENT_SETUP:')||
        r.amountSource!=='PAYMENT_AMOUNT'||r.accountSource!=='FIXED'||r.currencyBasis!=='BASE_CURRENCY'||
        r.transactionTypeKey||r.matchingConditions!==null||r.calculationSettings!==null||r.accountResolutionSettings!==null))return fail()
    const oldCash=await tx.ledgerAccount.findFirst({where:{...scope,id:cr.ledgerAccountId}})
    if(!oldCash||!oldCash.isCashAccount||oldCash.archivedAt||oldCash.status!=='ACTIVE'||
      ledgerSupportsCurrency(oldCash,currencyCode,baseCurrencyCode))return fail()
  }
  const cash = cashRows[0], method = methods.find(m=>m.code==='PTY-CASH')??methods[0]
  if ((cash && (!validCash(cash,currencyCode,baseCurrencyCode) || cash.id === debit.id)) || (method && !validMethod(method))) return fail()
  if (!cash) {
    if (await tx.ledgerAccount.count({ where:{ ...scope,code:cashCode } })) return fail()
    actions.push('CREATE_CASH_ACCOUNT')
  }
  if (!method) {
    if (await tx.paymentMethod.count({ where:{ tenantId:scope.tenantId,code:methodCode } })) return fail()
    actions.push('CREATE_CASH_METHOD')
  }
  const branchKey = hash([branch.branchId,currencyCode]).slice(0,24).toUpperCase()
  const ruleSetKey = `PUR-PAY-${branchKey}`
  const drCode = `PUR-PAY-DR-${branchKey}`, crCode = `PUR-PAY-CR-${branchKey}`
  if (await tx.postingRule.count({where:{...scope,OR:[{ruleSetKey},{ruleCode:{in:[drCode,crCode]}}]}})) return fail()
  actions.push('CREATE_PAYMENT_RULES')
  const periods = await tx.accountingPeriod.findMany({where:{...scope,status:'OPEN',startsAt:{lte:now},endsAt:{gt:now}},take:2})
  if (periods.length !== 1) return fail()
  const fingerprint = hash(['purchase-settlement-setup-currency-v2',actor.tenantId,actor.userId,actor.membershipId,actor.deviceId,
    q.legalEntityId,q.branchId,q.invoiceId,s.invoice.version,currencyCode,s.outstanding.toString(),account.id,account.version,debit.id,debit.version,
    periods[0].id,periods[0].version,cash?.id ?? null,cash?.version ?? null,cash?.code ?? cashCode,cash?.name ?? cashName,
    method?.id ?? null,method?.version ?? null,method?.code ?? methodCode,method?.name ?? methodName,actions])
  const result: PurchaseSettlementSetupResult = {...ids,currencyCode,cashAccountCode:cash?.code ?? cashCode,cashAccountName:cash?.name ?? cashName,
    paymentMethodCode:method?.code ?? methodCode,paymentMethodName:method?.name ?? methodName,payableAccountCode:debit.code,actions,fingerprint,applied:q.action === 'APPLY'}
  if (q.action === 'PREVIEW') return result
  if (q.fingerprint !== fingerprint || q.confirmed !== true) return fail()
  const fields = {createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  let cashId = cash?.id
  if (!cash) {
    const row = await tx.ledgerAccount.create({data:{...scope,...fields,code:cashCode,name:cashName,normalizedName:cashName.toLowerCase(),
      type:'ASSET',normalBalance:'DEBIT',currencyPolicy:currencyCode===baseCurrencyCode?'BASE_ONLY':'SPECIFIC_CURRENCY',currencyCode:currencyCode===baseCurrencyCode?null:currencyCode,status:'ACTIVE',activatedAt:now,isPostable:true,
      allowManualPosting:false,allowAutomaticPosting:true,requiresPartyAccount:false,allowNegativeBalance:false,isCashAccount:true,sourceKey:'METABASE:PURCHASE_PAYMENT_SETUP_V1'}})
    cashId = row.id
    await audit(tx,actor,q.legalEntityId,'LEDGER_ACCOUNT',row.id,null,{code:row.code,status:row.status,isCashAccount:true,allowAutomaticPosting:true,allowNegativeBalance:false},null,row.version)
  }
  let selectedMethod = method?.code
  if (!method) {
    const row = await tx.paymentMethod.create({data:{tenantId:scope.tenantId,...fields,code:methodCode,name:methodName,normalizedName:methodName.toLowerCase(),
      type:'CASH',status:'ACTIVE',activatedAt:now,isDefault:false,isSystemProtected:false,allowReceipts:false,allowDisbursements:true,allowRefunds:false,
      allowOfflineCapture:false,allowPartialPayment:true,isCashEquivalent:true,isElectronic:false}})
    selectedMethod = row.code
    await appendPaymentAudit(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,actionCode:'PAYMENT_METHOD_CREATE',resourceType:'PAYMENT_METHOD',resourceId:row.id,
      beforeVersion:null,beforeStatus:null,afterVersion:row.version,afterStatus:row.status,fields:['code','name','type','status','allowDisbursements']})
  }
  if (!cashId || !selectedMethod) return fail()
  const specifications: readonly {ledgerAccountId:string;ruleCode:string;side:'DEBIT'|'CREDIT';requiresPartyAccount:boolean}[] = [
    {ledgerAccountId:debit.id,ruleCode:drCode,side:'DEBIT',requiresPartyAccount:true},
    {ledgerAccountId:cashId,ruleCode:crCode,side:'CREDIT',requiresPartyAccount:false}
  ]
  for (const [i,spec] of specifications.entries()) {
    const row = await tx.postingRule.create({data:{...branch,...fields,...spec,ruleSetKey,ruleVersion:1,lineNumber:i+1,name:spec.ruleCode,
      status:'ACTIVE',sourceType:'PAYMENT',postingPurpose:'PRIMARY',documentSubtypeKey:subtype,paymentMethodCode:selectedMethod,
      amountSource:'PAYMENT_AMOUNT',accountSource:'FIXED',currencyBasis:'BASE_CURRENCY',effectiveFrom:now,approvedById:actor.userId,approvedAt:now,
      activatedAt:now,approvalReference:`LOCAL_OWNER_PAYMENT_SETUP:${fingerprint}`}})
    await audit(tx,actor,q.legalEntityId,'POSTING_RULE',row.id,null,{...spec,ruleSetKey,status:row.status,branchId:q.branchId,paymentMethodCode:selectedMethod,approvalReference:row.approvalReference},null,row.version)
  }
  const checked = await configuration(tx,s,now,false)
  if (checked.blocker !== null || checked.cash.id !== cashId || checked.method.code !== selectedMethod) return fail()
  return result
}

export async function setupPurchaseSettlement(context: RpcContext,q: PurchaseSettlementSetupRequest): Promise<PurchaseSettlementSetupResult> {
  if (!isPurchaseSettlementSetupRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorize(context,q)
  const authorities = await Promise.all([
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,q.legalEntityId),authorizePaymentMethodManage(context)
  ])
  if (authorities.some(a=>a.tenantId!==actor.tenantId || a.userId!==actor.userId || a.membershipId!==actor.membershipId || a.deviceId!==actor.deviceId || a.sessionId!==actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  try { return await db.$transaction(tx=>prepareSettlement(tx,actor,q,new Date()),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000}) }
  catch(error:unknown) { return mapPurchaseInvoiceFailure(error) }
}
