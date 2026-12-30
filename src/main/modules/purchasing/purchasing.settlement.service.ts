import { journalPurchaseFx, carryingPurchaseFx, purchaseFxFields, purchaseFxProof, convertPurchaseMinor, ledgerSupportsCurrency, PURCHASE_CARRY_SOURCE } from './purchasing.exchange-rate.service'
import { prepareFx } from '../payments/payments.party-settlements.posting'
// src/main/modules/purchasing/purchasing.settlement.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS, requirePaymentsActiveDevice } from '../payments/payments.access'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { canConfirmLocalInvoice } from './purchasing.invoices.workflow'
import { findVerifiedPurchaseInvoiceJournal } from './purchasing.invoices.integrity'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import { isPurchaseInvoiceIdRequest } from '../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceIdRequest } from '../../../shared/contracts/purchase-invoices'
import { isPurchaseSettlementRequest } from '../../../shared/contracts/purchase-settlement'
import type { PurchaseSettlementRequest, PurchaseSettlementState, PurchaseSettlementResult, SettlementBlocker } from '../../../shared/contracts/purchase-settlement'
import { findReturnCreditJournals, verifyReturnCreditSource, verifyReturnCreditJournal } from '../purchase-returns/purchase-returns.credit.ledger'
import { PurchaseStageFault } from './purchasing.policies'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'

type Tx = Prisma.TransactionClient
const proofInclude = { allocations: { take: 2 }, journalEntries: { take: 2, include: { lines: { take: 4 } } } } as const
type PaymentWithProof = Prisma.PaymentGetPayload<{ include: typeof proofInclude }>
const digest = (value: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail = (): never => { throw new RpcFault('CONFLICT') }

export async function authorize(context: RpcContext, q: Pick<PurchaseInvoiceIdRequest, 'legalEntityId' | 'branchId'>): Promise<PurchasingActor> {
  const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW, q.legalEntityId, q.branchId)
  const others = await Promise.all([
    authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_LOCAL, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.DISBURSEMENTS_MANAGE, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.LIFECYCLE_MANAGE, q.legalEntityId, q.branchId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, q.legalEntityId)
  ])
  if (others.some(a => a.tenantId !== actor.tenantId || a.userId !== actor.userId || a.membershipId !== actor.membershipId || a.deviceId !== actor.deviceId || a.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  return actor
}

export async function requireScope(tx: Tx, actor: PurchasingActor, q: PurchaseInvoiceIdRequest): Promise<void> {
  await verifyPurchaseOrderScope(tx, actor, q.legalEntityId, q.branchId)
  await requireAccountingDevice(tx, actor, q.legalEntityId, q.branchId)
  await requirePaymentsActiveDevice(tx, actor, q.legalEntityId, q.branchId)
  if (!await canConfirmLocalInvoice(tx, actor, { id: q.invoiceId, legalEntityId: q.legalEntityId, branchId: q.branchId })) throw new RpcFault('ACCESS_DENIED')
}

function paymentHash(p: PaymentWithProof): string {
  const a = p.allocations[0], j = p.journalEntries[0]
  if (!a || !j) return fail()
  return digest([...(p.internalNotes?['purchase-payment-v2',p.internalNotes,p.description]:['purchase-payment-v1']), p.id, p.tenantId, p.legalEntityId, p.branchId, p.sourceDocumentId,
    p.partyId, p.partyAccountId, p.paymentMethodId, p.paymentCode, p.currencyCode, p.amountMinor.toString(), p.idempotencyKey, p.approvalReference,
    p.postedById, p.postedAt?.toISOString(), a.id, a.purchaseInvoiceId, a.amountMinor.toString(),
    a.targetOutstandingBeforeMinor?.toString(), a.targetOutstandingAfterMinor?.toString(), j.id, j.entryCode, j.accountingPeriodId,
    j.postedAt?.toISOString(), j.postingRuleSetKey, j.postingRuleVersion, j.baseDebitMinor.toString(), j.baseCreditMinor.toString(),
    [...j.lines].sort((x,y) => x.lineNumber-y.lineNumber).map(l => [l.id,l.lineNumber,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),l.postingRuleId,...(p.currencyCode!==j.baseCurrencyCode?[l.lineKey,...purchaseFxProof(l)]:[])])])
}

function verifyPayment(p: PaymentWithProof, invoiceId: string, supplierId: string, accountId: string, payableLedgerId: string, currency: string, total: bigint, baseCurrency: string): boolean {
  const a = p.allocations[0], j = p.journalEntries[0]
  if (p.status !== 'POSTED' || !p.postedAt || !p.postedById || p.direction !== 'DISBURSEMENT' || p.source !== 'PURCHASE_INVOICE' ||
    p.sourceDocumentType !== 'PURCHASE_INVOICE' || p.sourceDocumentId !== invoiceId || p.partyId !== supplierId || p.partyAccountId !== accountId ||
    p.currencyCode !== currency || p.amountMinor <= 0n || p.amountMinor > total || p.allocatedAmountMinor !== p.amountMinor || p.unallocatedAmountMinor !== 0n ||
    p.reversesPaymentId || p.reversedAt || p.voidedAt || p.bankAccountId || p.posSessionId || p.feeAmountMinor !== 0n ||
    p.allocations.length !== 1 || !a || a.status !== 'POSTED' || !a.postedAt || a.kind !== 'APPLY' || a.targetType !== 'PURCHASE_INVOICE' ||
    a.purchaseInvoiceId !== invoiceId || a.partyAccountId !== accountId || a.currencyCode !== currency || a.amountMinor !== p.amountMinor ||
    a.targetTotalMinorSnapshot !== total || a.targetOutstandingBeforeMinor === null || a.targetOutstandingAfterMinor === null ||
    a.targetOutstandingAfterMinor < 0n || a.targetOutstandingBeforeMinor > total || a.targetOutstandingBeforeMinor - a.targetOutstandingAfterMinor !== p.amountMinor ||
    p.journalEntries.length !== 1 || !j || j.status !== 'POSTED' || j.sourceType !== 'PAYMENT' || j.sourceDocumentId !== p.id || j.paymentId !== p.id || j.purchaseInvoiceId !== null ||
    j.baseCurrencyCode !== baseCurrency || j.baseDebitMinor <= 0n || j.baseCreditMinor !== j.baseDebitMinor || j.lineCount !== j.lines.length || j.postedLineCount !== j.lineCount || ![2,3].includes(j.lineCount) || j.reversedAt ||
    !j.postedAt || j.postedById !== p.postedById || !j.postingHash) return false
  const dr = j.lines.find(l => l.lineNumber === 1), cr = j.lines.find(l => l.lineNumber === 2)
  if(!dr||!cr||dr.lineKey!=='PAYABLE'||cr.lineKey!=='CASH')return false
  const drFx=journalPurchaseFx(dr,baseCurrency),crFx=journalPurchaseFx(cr,baseCurrency)
  if(!drFx||!crFx||dr.currencyCode!==currency||cr.currencyCode!==currency)return false
  if(currency!==baseCurrency&&(dr.fxRateSource!==PURCHASE_CARRY_SOURCE||cr.fxRateSource!==PURCHASE_CARRY_SOURCE))return false
  if(dr.baseCreditMinor!==0n||cr.baseDebitMinor!==0n||dr.baseDebitMinor!==convertPurchaseMinor(p.amountMinor,drFx)||cr.baseCreditMinor!==convertPurchaseMinor(p.amountMinor,crFx))return false
  const difference=dr.baseDebitMinor-cr.baseCreditMinor,fxLine=j.lines.find(l=>l.lineKey==='FX')
  if(difference===0n?j.lines.length!==2||!!fxLine:!fxLine||j.lines.length!==3||fxLine.lineNumber!==3||
    fxLine.currencyCode!==baseCurrency||!journalPurchaseFx(fxLine,baseCurrency)||fxLine.partyAccountId!==null||
    fxLine.postingRuleId!==null||fxLine.source!=='SYSTEM'||fxLine.accountTypeSnapshot!==(difference>0n?'OTHER_INCOME':'OTHER_EXPENSE')||
    fxLine.debitMinor!==(difference<0n?-difference:0n)||fxLine.creditMinor!==(difference>0n?difference:0n)||
    fxLine.baseDebitMinor!==fxLine.debitMinor||fxLine.baseCreditMinor!==fxLine.creditMinor)return false
  if(j.baseDebitMinor!==(dr.baseDebitMinor>cr.baseCreditMinor?dr.baseDebitMinor:cr.baseCreditMinor))return false
  return dr.ledgerAccountId !== cr.ledgerAccountId && dr.partyAccountId === accountId && dr.ledgerAccountId === payableLedgerId && cr.partyAccountId === null &&
    dr.debitMinor === p.amountMinor && dr.creditMinor === 0n && cr.debitMinor === 0n && cr.creditMinor === p.amountMinor &&
    j.lines.every(l => l.sourceDocumentId === p.id && l.sourceDocumentType === 'PAYMENT' && (l.lineKey==='FX'?l.postingRuleId===null:l.source==='POSTING_RULE'&&!!l.postingRuleId)) && j.postingHash === paymentHash(p)
}

export async function loadInvoice(tx: Tx, actor: PurchasingActor, q: PurchaseInvoiceIdRequest) {
  const scope = { tenantId: actor.tenantId, legalEntityId: q.legalEntityId }
  const branch = { ...scope, branchId: q.branchId }
  const invoice = await tx.purchaseInvoice.findFirst({ where: { ...branch, id: q.invoiceId, status: 'POSTED' }, include: { lines: true } })
  if (!invoice) return fail()
  const journal = await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice)
  if (!journal) return fail()
  await verifyPurchaseSupplier(tx, actor, invoice.supplierPartyId, true)
  const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
  if (totals.length !== 1) return fail()
  const currencyCode = totals[0].currencyCode, total = BigInt(totals[0].totalMinor)
  const [settings, currency, documents] = await Promise.all([
    tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } }),
    tx.currency.findFirst({ where: { code: currencyCode, status: 'ACTIVE' }, select: { minorUnits: true } }),
    tx.purchaseReturn.findMany({ where: { ...branch, originalPurchaseInvoiceId: invoice.id, status: { notIn: ['VOIDED','CANCELLED'] } }, include: { lines: { take: 101 } }, take: 101 })
  ])
  const credit = journal?.lines.find(l => l.lineNumber === 2)
  if (!journal || !credit?.partyAccountId || !currency || currency.minorUnits < 0 || currency.minorUnits > 6 || settings?.functionalCurrencyCode !== journal.baseCurrencyCode || total <= 0n || total > MAX) return fail()
  const fx=journalPurchaseFx(credit,journal.baseCurrencyCode)
  if(!fx)return fail()
  const baseCurrencyCode=journal.baseCurrencyCode
  const account = await tx.partyAccount.findFirst({ where: { ...scope, id: credit.partyAccountId, partyId: invoice.supplierPartyId,
    currencyCode, accountType: 'PAYABLE', status: 'ACTIVE', archivedAt: null, ledgerAccountId: credit.ledgerAccountId, requireCreditApproval: false } })
  if (!account) return fail()
  let credited=0n,baseCredited=0n
  if (documents.length > 100 || documents.some(document => document.lines.length > 100)) return fail()
  if (documents.length) {
    for(const document of documents){
      if(document.status!=='POSTED'){if((await findReturnCreditJournals(tx,document)).length||document.postedAt||document.postedLineCount!==0)return fail();continue}
      if(document.supplierPartyId!==invoice.supplierPartyId||!await verifyReturnCreditSource(tx,document))return fail()
      const entries=await findReturnCreditJournals(tx,document)
      if(entries.length!==1||!await verifyReturnCreditJournal(tx,document,journal,entries[0]))return fail()
      const payable=entries[0].lines.find(l=>l.lineKey==='PAYABLE')
      if(!payable||payable.currencyCode!==currencyCode)return fail()
      credited+=payable.debitMinor
      baseCredited+=payable.baseDebitMinor
      if(credited>total)return fail()
    }
  }
  const payments = await tx.payment.findMany({ where: { ...branch, sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: invoice.id,
    status: { not: 'CANCELLED' } }, include: proofInclude, take: 201 })
  if (payments.length > 200) return fail()
  const ids = payments.map(p => p.id)
  if (ids.length && (await tx.refund.findFirst({ where: { ...branch, originalPaymentId: { in: ids }, status: { notIn: ['CANCELLED','FAILED','REJECTED'] } }, select: { id: true } }) ||
    await tx.payment.findFirst({ where: { ...branch, reversesPaymentId: { in: ids }, status: { notIn: ['CANCELLED','VOIDED','FAILED'] } }, select: { id: true } }))) return fail()
  const allocated = await tx.paymentAllocation.count({ where: { ...branch, purchaseInvoiceId: invoice.id, status: 'POSTED' } })
  if (allocated !== payments.length) return fail()
  let paid = 0n,basePaid=0n
  // Validate each payment before batching its exact audit predicates. No evidence is sampled.
  for (const payment of payments) {
    if (!verifyPayment(payment, invoice.id, invoice.supplierPartyId, account.id, credit.ledgerAccountId, currencyCode, total,baseCurrencyCode)) return fail()
    paid += payment.amountMinor
    basePaid+=payment.journalEntries[0].lines.find(l=>l.lineKey==='PAYABLE')!.baseDebitMinor
    if (paid > total) return fail()
  }
  const evidenceFor = (payment: PaymentWithProof) => [
    { resourceType: 'PAYMENT', resourceId: payment.id, actionCode: 'PURCHASE_PAYMENT_POST' },
    { resourceType: 'PAYMENT_ALLOCATION', resourceId: payment.allocations[0].id, actionCode: 'PURCHASE_PAYMENT_ALLOCATE' },
    { resourceType: 'JOURNAL_ENTRY', resourceId: payment.journalEntries[0].id, actionCode: 'PURCHASE_PAYMENT_JOURNAL_POST' }
  ]
  const evidenceKey = (actorUserId: string | null, e: { resourceType: string; resourceId: string; actionCode: string }) =>
    JSON.stringify([actorUserId, e.resourceType, e.resourceId, e.actionCode])
  // Bound SQLite parameters and reject duplicate or missing evidence rather than truncating it.
  for (let offset = 0; offset < payments.length; offset += 32) {
    const batch = payments.slice(offset, offset + 32)
    const predicates = batch.flatMap(payment => evidenceFor(payment).map(e => ({ ...e, actorUserId: payment.postedById })))
    const events = await tx.auditEvent.findMany({ where: { ...branch, outcome: 'SUCCESS', isFinancialEvent: true,
      resourceVersionAfter: 1, OR: predicates },
      select: { actorUserId: true, resourceType: true, resourceId: true, actionCode: true, afterStateHash: true },
      take: predicates.length + 1 })
    if (events.length !== predicates.length) return fail()
    const byKey = new Map(events.map(event => [evidenceKey(event.actorUserId, event), event]))
    if (byKey.size !== predicates.length) return fail()
    for (const payment of batch) {
      const j = payment.journalEntries[0]
      const afterHash = createHash('sha256').update(JSON.stringify({ lineFingerprint: j.postingHash, status: 'POSTED', version: 1 })).digest('hex')
      if (evidenceFor(payment).some(e => {
        const event = byKey.get(evidenceKey(payment.postedById, e))
        return !(event && event.afterStateHash === afterHash)
      })) return fail()
    }
  }
  if (payments.length >= 200 && paid + credited < total) return fail()
  const other = await tx.paymentAllocation.findFirst({ where: { ...branch, purchaseInvoiceId: invoice.id, status: { notIn: ['POSTED','CANCELLED'] } }, select: { id: true } })
  if (other) return fail()
  const refundPosition=await (await import('../payments/payments.return-refund.integrity')).readInvoiceReturnRefundPosition(tx,branch,account,invoice.id,total,paid,credited)
  const refunded=refundPosition.native
  const difference=total-paid-credited+refunded
  const bookOutstanding=journal.baseCreditMinor-basePaid-baseCredited+refundPosition.base
  if(difference>0n&&bookOutstanding<=0n)return fail()
  return { scope, branch, invoice, account, currencyCode,baseCurrencyCode,fx,bookOutstanding,total, paid, refunded, credited, supplierCredit:difference<0n?-difference:0n, outstanding: difference>0n?difference:0n, minorUnits: currency.minorUnits, payments }
}

type InvoiceState = Awaited<ReturnType<typeof loadInvoice>>

export function canExtendPurchaseCash(a:{type:string;isCashAccount:boolean;sourceKey:string|null;currencyPolicy:string;currencyCode:string|null;isSystemProtected:boolean}):boolean {
  return a.type==='ASSET'&&a.isCashAccount&&!a.isSystemProtected&&a.currencyPolicy==='BASE_ONLY'&&a.currencyCode===null&&
    ['METABASE:PURCHASE_PAYMENT_SETUP_V1','METABASE:PARTY_SETTLEMENT_V1'].includes(a.sourceKey??'')
}
/** New rules are currency-scoped; legacy generic rules remain readable for their compatible currency. */
export const purchasePaymentSubtype = (currency: string): string => `PURCHASE_DISBURSEMENT_${currency}`

export async function configuration(tx: Tx, s: InvoiceState, now: Date, requireFunds = true) {
  const { scope, branch, currencyCode, baseCurrencyCode, account } = s
  const blocked = (blocker: SettlementBlocker) => ({ blocker } as const)
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, status: 'OPEN', startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  const period = periods[0]
  if (periods.length !== 1 || !period || period.type !== 'REGULAR' || !period.allowAutomaticPosting || period.baseCurrencyCode !== baseCurrencyCode ||
    !period.openedAt || !period.openedById || period.openedAt > now || period.expectedEntryCount < period.postedEntryCount || period.postedEntryCount < 0n || period.expectedEntryCount >= MAX ||
    !await tx.fiscalYear.findFirst({ where: { ...scope, id: period.fiscalYearId, status: 'OPEN', startsAt: { lte: period.startsAt }, endsAt: { gte: period.endsAt } }, select: { id: true } })) return blocked('PERIOD_NOT_READY')
  const ruleScope = { ...scope, sourceType: 'PAYMENT' as const, status: 'ACTIVE' as const, postingPurpose: 'PRIMARY' as const, effectiveFrom: { lte: now }, AND: [
    { OR: [{ branchId: null }, { branchId: branch.branchId }] }, { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] }
  ] }
  const subtype=purchasePaymentSubtype(currencyCode)
  const specific=await tx.postingRule.findMany({where:{...ruleScope,documentSubtypeKey:subtype},take:3})
  if(!specific.length&&await tx.postingRule.count({where:{...scope,sourceType:'PAYMENT',postingPurpose:'PRIMARY',
    documentSubtypeKey:subtype,status:{in:['DRAFT','ACTIVE','SUSPENDED']},OR:[{branchId:null},{branchId:branch.branchId}]}}))
    return blocked('RULES_NOT_READY')
  const rules=specific.length?specific:await tx.postingRule.findMany({where:{...ruleScope,AND:[...ruleScope.AND,
    {OR:[{documentSubtypeKey:null},{documentSubtypeKey:'PURCHASE_DISBURSEMENT'}]}]},take:3})
  const expectedSubtype=specific.length?subtype:'PURCHASE_DISBURSEMENT'
  const dr = rules.find(r => r.side === 'DEBIT'), cr = rules.find(r => r.side === 'CREDIT')
  if (rules.length !== 2 || !dr || !cr || !dr.ledgerAccountId || !cr.ledgerAccountId || dr.ledgerAccountId !== account.ledgerAccountId || dr.ledgerAccountId === cr.ledgerAccountId ||
    dr.lineNumber === cr.lineNumber || !dr.requiresPartyAccount || cr.requiresPartyAccount || !dr.paymentMethodCode ||
    rules.some(r => r.documentSubtypeKey !== expectedSubtype || r.accountSource !== 'FIXED' || r.amountSource !== 'PAYMENT_AMOUNT' || r.currencyBasis !== 'BASE_CURRENCY' ||
      r.ruleSetKey !== dr.ruleSetKey || r.ruleVersion !== dr.ruleVersion || r.branchId !== dr.branchId || r.paymentMethodCode !== dr.paymentMethodCode ||
      !r.approvedAt || r.approvedAt > now || !r.approvedById || !r.approvalReference || !r.activatedAt || r.activatedAt > now || r.archivedAt ||
      r.appliesToReturns || r.appliesToReversals || !r.requireNonNegativeAmount || r.transactionTypeKey || r.taxCategoryCode || r.productCategoryCode ||
      r.matchingConditions !== null || r.calculationSettings !== null || r.accountResolutionSettings !== null)) return blocked('RULES_NOT_READY')
  const [debit, cash, method] = await Promise.all([
    tx.ledgerAccount.findFirst({ where: { ...scope, id: dr.ledgerAccountId } }),
    tx.ledgerAccount.findFirst({ where: { ...scope, id: cr.ledgerAccountId } }),
    tx.paymentMethod.findFirst({ where: { tenantId: scope.tenantId, code: dr.paymentMethodCode, status: 'ACTIVE', archivedAt: null, type: 'CASH', allowDisbursements: true,
      requiresReferenceNumber: false, requiresBankAccount: false, requiresCashDrawer: false, requiresPosSession: false, requiresApproval: false, requiresClearance: false, requiresExternalConfirmation: false, isElectronic: false } })
  ])
  if (!method) return blocked('PAYMENT_METHOD_NOT_READY')
  if (!debit || !cash || debit.type !== 'LIABILITY' || debit.normalBalance !== 'CREDIT' || debit.isCashAccount || cash.type !== 'ASSET' || cash.normalBalance !== 'DEBIT' || !cash.isCashAccount || cash.requiresPartyAccount ||
    [debit,cash].some(a => a.status !== 'ACTIVE' || a.archivedAt || !a.isPostable || !a.allowAutomaticPosting || a.isBankAccount || a.isTaxAccount || a.requiresBankReconciliation)) return blocked('CASH_ACCOUNT_NOT_READY')
  if(!ledgerSupportsCurrency(debit,currencyCode,baseCurrencyCode))return blocked('CASH_ACCOUNT_NOT_READY')
  if(!ledgerSupportsCurrency(cash,currencyCode,baseCurrencyCode)){
    return blocked(!specific.length&&dr.ruleSetKey.startsWith('PUR-PAY-')&&
      dr.approvalReference?.startsWith('LOCAL_OWNER_PAYMENT_SETUP:')&&cr.approvalReference?.startsWith('LOCAL_OWNER_PAYMENT_SETUP:')
      ?'RULES_NOT_READY':'CASH_ACCOUNT_NOT_READY')
  }
  if (await tx.journalLine.count({ where: { ...scope, ledgerAccountId: cash.id, entry: { ...branch, status: 'REVERSED' } } })) return blocked('CASH_ACCOUNT_NOT_READY')
  if (await tx.journalLine.count({where:{...scope,ledgerAccountId:cash.id,entry:{...scope,branchId:null,status:{in:['POSTED','REVERSED']}}}}))return blocked('CASH_ACCOUNT_NOT_READY')
  if (cash.currencyPolicy !== 'MULTI_CURRENCY' && await tx.journalLine.count({where:{...scope,ledgerAccountId:cash.id,currencyCode:{not:currencyCode},entry:{...branch,status:'POSTED'}}})) return blocked('CASH_ACCOUNT_NOT_READY')
  const where = { ...scope, ledgerAccountId: cash.id,currencyCode, entry: { ...branch, status: 'POSTED' as const } }
  if (await tx.journalLine.count({ where: { ...where, OR: [{ entry: { baseCurrencyCode: { not: baseCurrencyCode } } }, { entry: { accountingDate: { gt: now } } }, { entry: { postedAt: null } }, { entry: { postingHash: null } }, { entry: { postedById: null } }]  } })) return blocked('CASH_ACCOUNT_NOT_READY')
  if (await tx.journalLine.count({ where: { ...where, OR: [{ baseDebitMinor: { lt: 0n } }, { baseCreditMinor: { lt: 0n } }, { baseDebitMinor: { gt: 0n }, baseCreditMinor: { gt: 0n } }] } })) return blocked('CASH_ACCOUNT_NOT_READY')
  const balance = await tx.journalLine.aggregate({ where, _sum: { debitMinor:true,creditMinor:true,baseDebitMinor: true, baseCreditMinor: true } })
  const available = (balance._sum.debitMinor ?? 0n) - (balance._sum.creditMinor ?? 0n)
  const bookAvailable=(balance._sum.baseDebitMinor??0n)-(balance._sum.baseCreditMinor??0n)
  if(currencyCode===baseCurrencyCode&&bookAvailable!==available||bookAvailable<0n||bookAvailable>MAX||(available===0n)!==(bookAvailable===0n))return blocked('CASH_ACCOUNT_NOT_READY')
  if (available < 0n || (requireFunds && available === 0n) || available > MAX) return blocked('INSUFFICIENT_CASH')
  return { blocker: null, period, dr, cr, debit, cash, method, available,bookAvailable,
    fingerprint: digest([s.invoice.id, s.invoice.version, s.account.id, s.account.version, period.id, period.version, dr.id, dr.version, cr.id, cr.version, debit.id, debit.version, cash.id, cash.version, method.id, method.version, available.toString(),...(currencyCode!==baseCurrencyCode?[s.fx.reference,s.bookOutstanding.toString(),bookAvailable.toString()]:[])]) } as const
}

function view(s: InvoiceState, c: Awaited<ReturnType<typeof configuration>>): PurchaseSettlementState {
  const blocker = s.outstanding === 0n ? 'FULLY_PAID' : c.blocker === null && c.available === 0n ? 'INSUFFICIENT_CASH' : c.blocker
  return { legalEntityId: s.branch.legalEntityId, branchId: s.branch.branchId, invoiceId: s.invoice.id, version: s.invoice.version,
    currencyCode: s.currencyCode, minorUnits: s.minorUnits, totalMinor: s.total.toString(), paidMinor: s.paid.toString(), creditedMinor:s.credited.toString(),supplierCreditMinor:s.supplierCredit.toString(), outstandingMinor: s.outstanding.toString(),
    cashAvailableMinor: c.blocker === null ? c.available.toString() : '0', cashAccountName: c.blocker === null ? c.cash.name : null,
    paymentMethodName: c.blocker === null ? c.method.name : null, allowPartial: s.payments.length < 199 && s.invoice.allowPartialPayment && s.account.allowPartialSettlement && c.blocker === null && c.method.allowPartialPayment,
    configurationFingerprint: c.blocker === null && blocker === null ? c.fingerprint : null, blocker }
}

export async function nextCodes(tx: Tx, s: InvoiceState): Promise<{ paymentCode: string; journalCode: string }> {
  const p = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(paymentCode,4) AS INTEGER)),0) AS TEXT) AS maximum FROM Payment WHERE tenantId=${s.scope.tenantId} AND legalEntityId=${s.scope.legalEntityId} AND branchId=${s.branch.branchId} AND paymentCode GLOB 'PP-*' AND length(substr(paymentCode,4)) BETWEEN 1 AND 12 AND substr(paymentCode,4) NOT GLOB '*[^0-9]*'`)
  const j = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(entryCode,5) AS INTEGER)),0) AS TEXT) AS maximum FROM JournalEntry WHERE tenantId=${s.scope.tenantId} AND legalEntityId=${s.scope.legalEntityId} AND entryCode GLOB 'PPJ-*' AND length(substr(entryCode,5)) BETWEEN 1 AND 12 AND substr(entryCode,5) NOT GLOB '*[^0-9]*'`)
  function code(prefix: string, value: string | undefined): string {
    if (!value || !/^\d{1,12}$/.test(value)) return fail()
    const next = BigInt(value)+1n
    if (next > 999999999999n) return fail()
    return `${prefix}-${next.toString().padStart(6,'0')}`
  }
  return { paymentCode: code('PP',p[0]?.maximum), journalCode: code('PPJ',j[0]?.maximum) }
}

function result(q: PurchaseSettlementRequest, p: PaymentWithProof): PurchaseSettlementResult {
  return { legalEntityId: q.legalEntityId, branchId: q.branchId, invoiceId: q.invoiceId, paymentId: p.id, paymentCode: p.paymentCode,
    journalCode: p.journalEntries[0].entryCode, currencyCode: p.currencyCode, amountMinor: p.amountMinor.toString(), idempotencyKey: q.idempotencyKey }
}

export const purchaseSettlementService = {
  async get(context: RpcContext, q: PurchaseInvoiceIdRequest): Promise<PurchaseSettlementState> {
    if (!isPurchaseInvoiceIdRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorize(context,q), db = await connectDatabase()
    try { return await db.$transaction(async tx => {
      await requireScope(tx,actor,q)
      const s = await loadInvoice(tx,actor,q)
      return view(s,await configuration(tx,s,new Date(),false))
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }) } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  },
  async post(context: RpcContext, q: PurchaseSettlementRequest): Promise<PurchaseSettlementResult> {
    if (!isPurchaseSettlementRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorize(context,q), db = await connectDatabase()
    try { return await db.$transaction(tx => postPurchaseSettlementInTransaction(tx,actor,q),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }) } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  }
}

export async function postPurchaseSettlementInTransaction(tx: Tx, actor: PurchasingActor, q: PurchaseSettlementRequest, receiptMetadata?:{note:string;snapshot:string;reference?:string}): Promise<PurchaseSettlementResult> {
  if (!isPurchaseSettlementRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
  await requireScope(tx,actor,q)
  const s = await loadInvoice(tx,actor,q)
  const replay = await tx.payment.findFirst({ where: { tenantId: actor.tenantId, branchId: q.branchId, idempotencyKey: q.idempotencyKey }, include: proofInclude })
  if (replay) {
    if (replay.legalEntityId !== q.legalEntityId || replay.createdById !== actor.userId || replay.originDeviceId !== actor.deviceId || replay.amountMinor.toString() !== q.amountMinor ||
      q.version !== s.invoice.version || replay.currencyCode !== q.currencyCode || replay.approvalReference !== `LOCAL_OWNER_PAYMENT:${q.configurationFingerprint}` || replay.allocations[0]?.targetOutstandingBeforeMinor?.toString() !== q.expectedOutstandingMinor ||
      !verifyPayment(replay,q.invoiceId,s.invoice.supplierPartyId,s.account.id,s.account.ledgerAccountId ?? '',s.currencyCode,s.total,s.baseCurrencyCode)) return fail()
    return result(q,replay)
  }
  const now = new Date(), c = await configuration(tx,s,now), amount = BigInt(q.amountMinor)
  if (c.blocker !== null) throw new PurchaseStageFault('SETUP_REQUIRED', c.blocker)
  if (amount > c.available) throw new PurchaseStageFault('INVALID_REQUEST', 'INSUFFICIENT_CASH')
  if (s.payments.length >= 200 || q.version !== s.invoice.version || q.currencyCode !== s.currencyCode || q.expectedOutstandingMinor !== s.outstanding.toString() || q.configurationFingerprint !== c.fingerprint ||
    amount > s.outstanding || ((s.payments.length >= 199 || !s.invoice.allowPartialPayment || !s.account.allowPartialSettlement || !c.method.allowPartialPayment) && amount !== s.outstanding)) return fail()
  const {readPartyFinancialAccounts}=await import('../parties/parties.financial-account.service')
  const ledger=(await readPartyFinancialAccounts(tx,s.branch,[s.account.partyId])).get(s.account.partyId)?.find(a=>a.id===s.account.id)
  if(!ledger||amount>BigInt(ledger.balanceMinor))throw new PurchaseStageFault('CONFLICT', 'SUPPLIER_BALANCE_NOT_VERIFIED')
  const { scope, branch, account, invoice, currencyCode,baseCurrencyCode } = s
  if(!ledgerSupportsCurrency(c.cash,currencyCode,baseCurrencyCode)||!ledgerSupportsCurrency(c.debit,currencyCode,baseCurrencyCode))throw new PurchaseStageFault('SETUP_REQUIRED','PAYMENT_LEDGER_CURRENCY_UNSUPPORTED')
  const payableBase=(amount*s.bookOutstanding+s.outstanding/2n)/s.outstanding
  const cashBase=(amount*c.bookAvailable+c.available/2n)/c.available
  if(payableBase<=0n||cashBase<=0n||payableBase>MAX||cashBase>MAX)return fail()
  const difference=payableBase-cashBase
  const exchangeLedger=difference!==0n?await prepareFx(tx,actor,branch,difference>0n,now):null
  if(exchangeLedger&&[c.debit.id,c.cash.id].includes(exchangeLedger.id))return fail()
  const totalBase=payableBase>cashBase?payableBase:cashBase,lineCount=exchangeLedger?3:2
  const payableFx=carryingPurchaseFx(s.fx,payableBase,amount),cashFx=carryingPurchaseFx(s.fx,cashBase,amount)
  const codes = await nextCodes(tx,s)
  const actorFields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  const approvalReference = `LOCAL_OWNER_PAYMENT:${q.configurationFingerprint}`
  const party=await tx.party.findFirst({where:{tenantId:actor.tenantId,id:invoice.supplierPartyId},select:{code:true,displayName:true}})
  if(!party)return fail()
  const p = await tx.payment.create({ data: { ...branch, ...actorFields, partyCodeSnapshot:party.code,partyNameSnapshot:party.displayName,paymentCode: codes.paymentCode, partyId: invoice.supplierPartyId, partyAccountId: account.id,
    paymentMethodId: c.method.id, paymentMethodCodeSnapshot: c.method.code, paymentMethodNameSnapshot: c.method.name, partyAccountCodeSnapshot: account.accountCode,
    direction: 'DISBURSEMENT', status: 'POSTED', source: 'PURCHASE_INVOICE', settlementStatus: 'NOT_REQUIRED', currencyCode, amountMinor: amount,
    allocatedAmountMinor: amount, unallocatedAmountMinor: 0n, sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: invoice.id,
    idempotencyKey: q.idempotencyKey, description:receiptMetadata?.note??null, internalNotes:receiptMetadata?.snapshot??null,referenceNumber:receiptMetadata?.reference??null, paymentDate: now, effectiveAt: now, lastAllocatedAt: now,
    isSystemGenerated: true, requiresApproval: true, approvedAt: now, approvedById: actor.userId, approvalReference, postedAt: now, postedById: actor.userId } })
  const allocation = await tx.paymentAllocation.create({ data: { ...branch, ...actorFields, paymentId: p.id, partyAccountId: account.id, currencyCode,
    allocationKey: 'INVOICE', allocationNumber: 1, kind: 'APPLY', status: 'POSTED', targetType: 'PURCHASE_INVOICE', purchaseInvoiceId: invoice.id,
    amountMinor: amount, targetDocumentNumberSnapshot: invoice.invoiceCode, targetDocumentDateSnapshot: invoice.invoiceDate, targetCurrencyCodeSnapshot: currencyCode,
    targetTotalMinorSnapshot: s.total, targetOutstandingBeforeMinor: s.outstanding, targetOutstandingAfterMinor: s.outstanding-amount,
    paymentAmountMinorSnapshot: amount, paymentUnallocatedBeforeMinor: amount, paymentUnallocatedAfterMinor: 0n, allocatedById: actor.userId,
    postedById: actor.userId, allocatedAt: now, postedAt: now, effectiveAt: now, sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: invoice.id } })
  const j = await tx.journalEntry.create({ data: { ...branch, ...actorFields, accountingPeriodId: c.period.id, baseCurrencyCode, entryCode: codes.journalCode,
    type: 'AUTOMATIC', status: 'POSTED', sourceType: 'PAYMENT', paymentId: p.id, sourceDocumentId: p.id, sourceDocumentNumber: p.paymentCode, sourceAggregateVersion: p.version,
    description: p.paymentCode, accountingDate: now, documentDate: now, effectiveAt: now, baseDebitMinor: totalBase, baseCreditMinor: totalBase, lineCount, postedLineCount: lineCount,
    sourceCurrencyTotalsSnapshot: [{ currencyCode, totalMinor: amount.toString() }], isSystemGenerated: true, requiresApproval: true,
    postingRuleSetKey: c.dr.ruleSetKey, postingRuleVersion: c.dr.ruleVersion, calculationHash: q.configurationFingerprint,
    idempotencyKey: `purchase-payment-post:${p.id}`, approvedAt: now, approvedById: actor.userId, approvalReference, postedAt: now, postedById: actor.userId } })
  const entries = [{ ledger: c.debit, rule: c.dr, party: account.id, code: account.accountCode, debit: amount, credit: 0n, key: 'PAYABLE' },
    { ledger: c.cash, rule: c.cr, party: null, code: null, debit: 0n, credit: amount, key: 'CASH' }]
  const lines = await tx.journalLine.createMany({ data: entries.map((e,i) => ({ ...scope, journalEntryId: j.id, ledgerAccountId: e.ledger.id, partyAccountId: e.party,
    currencyCode, ...purchaseFxFields(e.key==='PAYABLE'?payableFx:cashFx,PURCHASE_CARRY_SOURCE), lineKey: e.key, lineNumber: i+1, source: 'POSTING_RULE' as const, debitMinor: e.debit, creditMinor: e.credit, baseDebitMinor: e.debit>0n?payableBase:0n, baseCreditMinor: e.credit>0n?cashBase:0n,
    accountCodeSnapshot: e.ledger.code, accountNameSnapshot: e.ledger.name, accountTypeSnapshot: e.ledger.type, normalBalanceSnapshot: e.ledger.normalBalance,
    partyAccountCodeSnapshot: e.code, sourceDocumentType: 'PAYMENT', sourceDocumentId: p.id, postingRuleId: e.rule.id, postingRuleSetKey: e.rule.ruleSetKey, postingRuleVersion: e.rule.ruleVersion,
    isSystemGenerated: true, createdById: actor.userId, originDeviceId: actor.deviceId })) })
  if (lines.count !== 2) return fail()
  if(exchangeLedger){
    const debit=difference<0n?-difference:0n,credit=difference>0n?difference:0n
    await tx.journalLine.create({data:{...scope,journalEntryId:j.id,ledgerAccountId:exchangeLedger.id,currencyCode:baseCurrencyCode,lineKey:'FX',lineNumber:3,source:'SYSTEM',
      debitMinor:debit,creditMinor:credit,baseDebitMinor:debit,baseCreditMinor:credit,accountCodeSnapshot:exchangeLedger.code,accountNameSnapshot:exchangeLedger.name,
      accountTypeSnapshot:exchangeLedger.type,normalBalanceSnapshot:exchangeLedger.normalBalance,sourceDocumentType:'PAYMENT',sourceDocumentId:p.id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})
    if((await tx.ledgerAccount.updateMany({where:{...scope,id:exchangeLedger.id,version:exchangeLedger.version,status:'ACTIVE'},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  }
  const periodChanged = await tx.accountingPeriod.updateMany({ where: { ...scope, id: c.period.id, version: c.period.version, status: 'OPEN', allowAutomaticPosting: true }, data: {
    expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: j.id, lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  const payableChanged = await tx.partyAccount.updateMany({ where: { ...scope, id: account.id, version: account.version, status: 'ACTIVE' }, data: { lastActivityAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  for (const e of entries) {
    const changed = await tx.ledgerAccount.updateMany({ where: { ...scope, id: e.ledger.id, version: e.ledger.version, status: 'ACTIVE', allowAutomaticPosting: true }, data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) return fail()
  }
  if (periodChanged.count !== 1 || payableChanged.count !== 1) return fail()
  const proof = await tx.payment.findFirst({ where: { ...branch, id: p.id }, include: proofInclude })
  if (!proof) return fail()
  const hash = paymentHash(proof)
  const changed = await tx.journalEntry.updateMany({ where: { ...scope, id: j.id, postingHash: null, status: 'POSTED' }, data: { postingHash: hash } })
  if (changed.count !== 1) return fail()
  for (const event of [{ resourceType: 'PAYMENT' as const, actionCode: 'PURCHASE_PAYMENT_POST', id: p.id }, { resourceType: 'PAYMENT_ALLOCATION' as const, actionCode: 'PURCHASE_PAYMENT_ALLOCATE', id: allocation.id }, { resourceType: 'JOURNAL_ENTRY' as const, actionCode: 'PURCHASE_PAYMENT_JOURNAL_POST', id: j.id }]) {
    await appendPurchasingDocumentAudit(tx,actor,{ legalEntityId: q.legalEntityId, branchId: q.branchId, resourceType: event.resourceType, actionCode: event.actionCode,
      before: null, after: { id: event.id, status: 'POSTED', version: 1 }, changedFields: ['status','amountMinor'], lineFingerprint: hash, financialPosting: true })
  }
  const saved = await tx.payment.findFirst({ where: { ...branch, id: p.id }, include: proofInclude })
  if (!saved || !verifyPayment(saved,invoice.id,invoice.supplierPartyId,account.id,c.debit.id,currencyCode,s.total,baseCurrencyCode)) return fail()
  return result(q,saved)
}
