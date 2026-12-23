import { isCurrencyCode } from '../../../shared/contracts/money'
import { readSalesFx, SALES_FX_SOURCE, convertSalesMinor, journalSalesFx, ratio, salesFxFields, salesFxProof, ledgerSupportsCurrency, SALES_CARRY_SOURCE } from './sales.exchange-rate.service'
import { inspectJournalIntegrityTotals } from '../accounting/accounting.journals.integrity.logic'
// src/main/modules/sales/sales.settlement.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { OperationFault } from '../../platform/ipc/operation-fault'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import type { SalesActor } from './sales.permission-definitions'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS, requirePaymentsActiveDevice } from '../payments/payments.access'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { verifySalesScope, verifySalesCustomer } from './sales.orders.eligibility'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'
import { verifyPostedSalesJournal } from './sales.invoices.posting'
import { appendSalesReceiptAudit } from './sales.receipts.audit'
import { accountingFailure } from '../accounting/accounting.access'
import { calculateSalesOutstanding, isSalesSettlementScope, isSalesSettlementRequest } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import type { SalesSettlementScope, SalesSettlementRequest, SalesSettlementState, SalesSettlementResult, SettlementBlocker } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'

type Tx = Prisma.TransactionClient
export const proofInclude = { allocations: { take: 2 }, journalEntries: { take: 2, include: { lines: { take: 3 } } } } as const
export type PaymentWithProof = Prisma.PaymentGetPayload<{ include: typeof proofInclude }>
const digest = (value: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail = (): never => { throw new RpcFault('CONFLICT') }

export async function authorize(context: RpcContext, q: Pick<SalesSettlementScope, 'legalEntityId' | 'branchId'>): Promise<SalesActor> {
  const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW, q.legalEntityId, q.branchId)
  const others = await Promise.all([
    authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_POST, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.RECEIPTS_MANAGE, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE, q.legalEntityId, q.branchId),
    authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.LIFECYCLE_MANAGE, q.legalEntityId, q.branchId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, q.legalEntityId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE, q.legalEntityId)
  ])
  if (others.some(a => a.tenantId !== actor.tenantId || a.userId !== actor.userId || a.membershipId !== actor.membershipId || a.deviceId !== actor.deviceId || a.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  return actor
}

export async function requireScope(tx: Tx, actor: SalesActor, q: SalesSettlementScope): Promise<void> {
  await verifySalesScope(tx, actor, q.legalEntityId, q.branchId)
  await requireAccountingDevice(tx, actor, q.legalEntityId, q.branchId)
  await requirePaymentsActiveDevice(tx, actor, q.legalEntityId, q.branchId)
  if (await localSalesOwnerBlocker(tx, actor, q.legalEntityId, q.branchId) || await tx.userMembership.count({ where: { tenantId: actor.tenantId, status: { notIn: ['REVOKED','LEFT'] } } }) !== 1) throw new RpcFault('ACCESS_DENIED')
}

function isReceiptAuditSnapshot(value: unknown, hash: string | null): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return Object.keys(row).length === 3 && row.status === 'POSTED' && row.version === 1 && row.lineFingerprint === hash
}

function paymentHash(p: PaymentWithProof): string {
  const a = p.allocations[0], j = p.journalEntries[0]
  if (!a || !j) return fail()
  return digest([...(p.internalNotes ? ['sales-receipt-v2', p.internalNotes, p.description] : ['sales-receipt-v1']), p.id, p.tenantId, p.legalEntityId, p.branchId, p.sourceDocumentId,
    p.partyId, p.partyAccountId, p.paymentMethodId, p.paymentCode, p.currencyCode, p.amountMinor.toString(), p.idempotencyKey, p.approvalReference,
    p.postedById, p.postedAt?.toISOString(), a.id, a.salesInvoiceId, a.amountMinor.toString(),
    a.targetOutstandingBeforeMinor?.toString(), a.targetOutstandingAfterMinor?.toString(), j.id, j.entryCode, j.accountingPeriodId,
    j.postedAt?.toISOString(), j.postingRuleSetKey, j.postingRuleVersion, j.baseDebitMinor.toString(), j.baseCreditMinor.toString(),
    [...j.lines].sort((x,y) => x.lineNumber-y.lineNumber).map(l => [l.id,l.lineNumber,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),l.postingRuleId,...(l.currencyCode!==j.baseCurrencyCode?salesFxProof(l):[])])])
}

function verifyPayment(p: PaymentWithProof, invoiceId: string, customerId: string, accountId: string, receivableLedgerId: string, currency: string, total: bigint): boolean {
  const a = p.allocations[0], j = p.journalEntries[0]
  if (p.status !== 'POSTED' || p.settlementStatus !== 'NOT_REQUIRED' || p.isAdvancePayment || p.requiresClearance || p.posTerminalId || !p.postedAt || !p.postedById || !p.approvedAt || p.approvedById !== p.postedById || !p.approvalReference?.startsWith('LOCAL_OWNER_RECEIPT:') || p.direction !== 'RECEIPT' || p.source !== 'SALES_INVOICE' ||
    p.sourceDocumentType !== 'SALES_INVOICE' || p.sourceDocumentId !== invoiceId || p.partyId !== customerId || p.partyAccountId !== accountId ||
    p.currencyCode !== currency || p.amountMinor <= 0n || p.amountMinor > total || p.allocatedAmountMinor !== p.amountMinor || p.unallocatedAmountMinor !== 0n ||
    p.reversesPaymentId || p.reversedAt || p.voidedAt || p.bankAccountId || p.posSessionId || p.feeAmountMinor !== 0n ||
    p.allocations.length !== 1 || !a || a.status !== 'POSTED' || !a.postedAt || a.postedById !== p.postedById || a.kind !== 'APPLY' || a.targetType !== 'SALES_INVOICE' ||
    a.salesInvoiceId !== invoiceId || a.paymentId !== p.id || a.tenantId !== p.tenantId || a.legalEntityId !== p.legalEntityId || a.branchId !== p.branchId || a.partyAccountId !== accountId || a.currencyCode !== currency || a.amountMinor !== p.amountMinor ||
    a.targetTotalMinorSnapshot !== total || a.targetOutstandingBeforeMinor === null || a.targetOutstandingAfterMinor === null ||
    a.targetOutstandingAfterMinor < 0n || a.targetOutstandingBeforeMinor > total || a.targetOutstandingBeforeMinor - a.targetOutstandingAfterMinor !== p.amountMinor ||
    p.journalEntries.length !== 1 || !j || j.status !== 'POSTED' || j.sourceType !== 'PAYMENT' || j.sourceDocumentId !== p.id || j.paymentId !== p.id || j.salesInvoiceId !== null || j.purchaseInvoiceId !== null || j.tenantId !== p.tenantId || j.legalEntityId !== p.legalEntityId || j.branchId !== p.branchId ||
    !inspectJournalIntegrityTotals(j).balanced || j.lineCount !== j.lines.length || j.postedLineCount !== j.lines.length || ![2,3].includes(j.lines.length) || j.reversedAt ||
    !j.postedAt || j.postedById !== p.postedById || j.approvalReference !== p.approvalReference || !j.postingHash) return false
  const dr = j.lines.find(l => l.lineNumber === 1), cr = j.lines.find(l => l.lineNumber === 2)
  const fx=j.lines.find(l=>l.lineKey==='FX')
  if(!dr||!cr)return false
  const diff=dr.baseDebitMinor-cr.baseCreditMinor
  if(diff===0n?fx||j.lines.length!==2:!fx||j.lines.length!==3||fx.lineNumber!==3||fx.partyAccountId!==null||fx.currencyCode!==j.baseCurrencyCode||
    fx.debitMinor!==(diff<0n?-diff:0n)||fx.creditMinor!==(diff>0n?diff:0n)||fx.accountTypeSnapshot!==(diff>0n?'OTHER_INCOME':'OTHER_EXPENSE')||fx.postingRuleId!==null||fx.source!=='SYSTEM')return false
  return !!dr && !!cr && dr.lineKey === 'CASH' && cr.lineKey === 'RECEIVABLE' && dr.ledgerAccountId !== cr.ledgerAccountId && cr.partyAccountId === accountId && cr.ledgerAccountId === receivableLedgerId && dr.partyAccountId === null &&
    dr.debitMinor === p.amountMinor && dr.creditMinor === 0n &&  cr.debitMinor === 0n && cr.creditMinor === p.amountMinor &&
    j.lines.every(l => l.tenantId === p.tenantId && l.legalEntityId === p.legalEntityId && l.currencyCode === (l.lineKey==='FX'?j.baseCurrencyCode:currency) && !!journalSalesFx(l,j.baseCurrencyCode) && l.sourceDocumentId === p.id && l.sourceDocumentType === 'PAYMENT' && (l.lineKey==='FX'?l.postingRuleId===null:!!l.postingRuleId)) && j.postingHash === paymentHash(p)
}

export type SalesReceiptCreditReader = (tx: Tx, actor: SalesActor, q: SalesSettlementScope) => Promise<bigint>

export async function loadInvoice(tx: Tx, actor: SalesActor, q: SalesSettlementScope, readVerifiedCredits?: SalesReceiptCreditReader) {
  const scope = { tenantId: actor.tenantId, legalEntityId: q.legalEntityId }
  const branch = { ...scope, branchId: q.branchId }
  const invoice = await tx.salesInvoice.findFirst({ where: { ...branch, id: q.invoiceId, status: 'POSTED' }, include: { lines: true, currencyTotals: true } })
  if (!invoice || !invoice.customerPartyId || !await verifyPostedSalesJournal(tx, actor, invoice)) return fail()
  const customerId = invoice.customerPartyId
  const party = await verifySalesCustomer(tx, actor, customerId, true)
  const totals = invoice.currencyTotals
  if (totals.length !== 1 || !totals[0].isFinalized) return fail()
  const total = totals[0].totalAmountMinor
  const rawCurrency = totals[0].currencyCode
  if (!isCurrencyCode(rawCurrency)) return fail()
  const currencyCode = rawCurrency
  const [settings, currency, journal, returns] = await Promise.all([
    tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } }),
    tx.currency.findFirst({ where: { code: currencyCode, status: 'ACTIVE' }, select: { minorUnits: true } }),
    tx.journalEntry.findFirst({ where: { ...branch, salesInvoiceId: invoice.id, status: 'POSTED' }, include: { lines: true } }),
    tx.salesReturn.count({ where: { ...branch, originalSalesInvoiceId: invoice.id, ...(readVerifiedCredits ? {} : { status: { notIn: ['VOIDED','CANCELLED'] } }) } })
  ])
  const receivable = journal?.lines.find(l => l.lineKey === 'RECEIVABLE')
  if (!journal || !receivable?.partyAccountId || !currency || currency.minorUnits < 0 || currency.minorUnits > 6 || settings?.functionalCurrencyCode !== journal.baseCurrencyCode || total <= 0n || total > MAX) return fail()
  const fx=journalSalesFx(receivable,journal.baseCurrencyCode)
  if(!fx)return fail()
  const account = await tx.partyAccount.findFirst({ where: { ...scope, id: receivable.partyAccountId, partyId: customerId,
    currencyCode, accountType: 'RECEIVABLE', status: 'ACTIVE', archivedAt: null, ledgerAccountId: receivable.ledgerAccountId, requireCreditApproval: false, holdReasonCode: null } })
  if (!account || account.version >= 2147483647) return fail()
  if (returns && !readVerifiedCredits) return fail()
  const credited = returns && readVerifiedCredits ? await readVerifiedCredits(tx, actor, q) : 0n
  if (typeof credited !== 'bigint' || credited < 0n || credited > total) return fail()
  const payments = await tx.payment.findMany({ where: { ...branch, sourceDocumentType: 'SALES_INVOICE', sourceDocumentId: invoice.id,
    status: { not: 'CANCELLED' } }, include: proofInclude, take: 201 })
  if (payments.length > 200) return fail()
  const ids = payments.map(p => p.id)
  if (ids.length && (await tx.refund.findFirst({ where: { ...branch, originalPaymentId: { in: ids }, status: { notIn: ['CANCELLED','FAILED','REJECTED'] } }, select: { id: true } }) ||
    await tx.payment.findFirst({ where: { ...branch, reversesPaymentId: { in: ids }, status: { notIn: ['CANCELLED','VOIDED','FAILED'] } }, select: { id: true } }))) return fail()
  const allocated = await tx.paymentAllocation.count({ where: { ...branch, salesInvoiceId: invoice.id, status: 'POSTED' } })
  if (allocated !== payments.length) return fail()
  let paid = 0n
  // Validate each payment before batching its exact audit predicates. No evidence is sampled.
  for (const payment of payments) {
    if (!verifyPayment(payment, invoice.id, customerId, account.id, receivable.ledgerAccountId, currencyCode, total)) return fail()
    paid += payment.amountMinor
    if (paid > total) return fail()
  }
  const evidenceFor = (payment: PaymentWithProof) => [
    { resourceType: 'PAYMENT', resourceId: payment.id, actionCode: 'SALES_RECEIPT_POST' },
    { resourceType: 'PAYMENT_ALLOCATION', resourceId: payment.allocations[0].id, actionCode: 'SALES_RECEIPT_ALLOCATE' },
    { resourceType: 'JOURNAL_ENTRY', resourceId: payment.journalEntries[0].id, actionCode: 'SALES_RECEIPT_JOURNAL_POST' }
  ]
  const evidenceKey = (actorUserId: string | null, e: { resourceType: string; resourceId: string; actionCode: string }) =>
    JSON.stringify([actorUserId, e.resourceType, e.resourceId, e.actionCode])
  // Bound SQLite parameters and reject duplicate or missing evidence rather than truncating it.
  for (let offset = 0; offset < payments.length; offset += 32) {
    const batch = payments.slice(offset, offset + 32)
    const predicates = batch.flatMap(payment => evidenceFor(payment).map(e => ({ ...e, actorUserId: payment.postedById })))
    const events = await tx.auditEvent.findMany({ where: { ...branch, outcome: 'SUCCESS', isFinancialEvent: true,
      resourceVersionAfter: 1, OR: predicates },
      select: { actorUserId: true, resourceType: true, resourceId: true, actionCode: true, afterStateHash: true, afterSnapshot: true },
      take: predicates.length + 1 })
    if (events.length !== predicates.length) return fail()
    const byKey = new Map(events.map(event => [evidenceKey(event.actorUserId, event), event]))
    if (byKey.size !== predicates.length) return fail()
    for (const payment of batch) {
      const j = payment.journalEntries[0]
      const afterHash = createHash('sha256').update(JSON.stringify({ lineFingerprint: j.postingHash, status: 'POSTED', version: 1 })).digest('hex')
      if (evidenceFor(payment).some(e => {
        const event = byKey.get(evidenceKey(payment.postedById, e))
        return !(event && event.afterStateHash === afterHash && isReceiptAuditSnapshot(event.afterSnapshot, j.postingHash))
      })) return fail()
    }
  }
  if (payments.length >= 200 && paid + credited < total) return fail()
  const other = await tx.paymentAllocation.count({ where: { ...branch, salesInvoiceId: invoice.id, status: { notIn: ['POSTED','CANCELLED'] } } })
  if (other) return fail()
  const refundPosition=await (await import('../payments/payments.return-refund.integrity')).readInvoiceReturnRefundPosition(tx,branch,account,invoice.id,total,paid,credited)
  const refunded=refundPosition.native
  const basePaid=payments.reduce((sum,p)=>sum+(p.journalEntries[0].lines.find(l=>l.lineKey==='RECEIVABLE')?.baseCreditMinor??0n),0n)
  const creditJournal=credited>0n?await tx.journalLine.aggregate({where:{...scope,partyAccountId:account.id,lineKey:'RECEIVABLE',entry:{...branch,status:'POSTED',sourceType:'SALES_RETURN',salesReturn:{originalSalesInvoiceId:invoice.id}}},_sum:{baseCreditMinor:true,creditMinor:true}}):null
  if(creditJournal&&creditJournal._sum.creditMinor!==credited)return fail()
  const baseCredited=creditJournal?creditJournal._sum.baseCreditMinor??0n:0n
  const bookOutstanding=receivable.baseDebitMinor-basePaid-baseCredited+refundPosition.base
  const { outstanding, customerCredit } = calculateSalesOutstanding(total, paid-refunded, credited)
  return { scope, branch, invoice, customerId, party, account, currencyCode, baseCurrencyCode:journal.baseCurrencyCode,fx,total, paid, refunded, credited, bookOutstanding, basePaid, baseCredited, baseRefunded:refundPosition.base, customerCredit, outstanding, minorUnits: currency.minorUnits, payments }
}

type InvoiceState = Awaited<ReturnType<typeof loadInvoice>>

export async function configuration(tx: Tx, s: InvoiceState, now: Date) {
  const { scope, branch, currencyCode, account } = s
  const blocked = (blocker: SettlementBlocker) => ({ blocker } as const)
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, status: 'OPEN', startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  const period = periods[0]
  if (periods.length !== 1 || !period || period.type !== 'REGULAR' || !period.allowAutomaticPosting || period.baseCurrencyCode !== s.baseCurrencyCode ||
    !period.openedAt || !period.openedById || period.openedAt > now || period.expectedEntryCount < period.postedEntryCount || period.postedEntryCount < 0n || period.expectedEntryCount >= MAX || period.version >= 2147483647 ||
    !await tx.fiscalYear.findFirst({ where: { ...scope, id: period.fiscalYearId, status: 'OPEN', startsAt: { lte: period.startsAt }, endsAt: { gte: period.endsAt } }, select: { id: true } })) return blocked('PERIOD_NOT_READY')
  const currentFx=await readSalesFx(tx,scope,currencyCode,now)
  const rules = await tx.postingRule.findMany({ where: { ...scope, sourceType: 'PAYMENT', status: 'ACTIVE', postingPurpose: 'PRIMARY', effectiveFrom: { lte: now }, AND: [
    { OR: [{ branchId: null }, { branchId: branch.branchId }] }, { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] },
    { documentSubtypeKey: 'SALES_RECEIPT' } ] }, take: 3 })
  const dr = rules.find(r => r.side === 'DEBIT'), cr = rules.find(r => r.side === 'CREDIT')
  if (rules.length !== 2 || !dr || !cr || !dr.ledgerAccountId || !cr.ledgerAccountId || cr.ledgerAccountId !== account.ledgerAccountId || dr.ledgerAccountId === cr.ledgerAccountId ||
    dr.lineNumber === cr.lineNumber || dr.requiresPartyAccount || !cr.requiresPartyAccount || !dr.paymentMethodCode ||
    rules.some(r => r.documentSubtypeKey !== 'SALES_RECEIPT' || r.accountSource !== 'FIXED' || r.amountSource !== 'PAYMENT_AMOUNT' || r.currencyBasis !== 'BASE_CURRENCY' ||
      r.ruleSetKey !== dr.ruleSetKey || r.ruleVersion !== dr.ruleVersion || r.branchId !== dr.branchId || r.paymentMethodCode !== dr.paymentMethodCode ||
      !r.approvedAt || r.approvedAt > now || !r.approvedById || !r.approvalReference || !r.activatedAt || r.activatedAt > now || r.archivedAt ||
      r.appliesToReturns || r.appliesToReversals || !r.requireNonNegativeAmount || r.transactionTypeKey || r.taxCategoryCode || r.productCategoryCode ||
      r.matchingConditions !== null || r.calculationSettings !== null || r.accountResolutionSettings !== null)) return blocked('RULES_NOT_READY')
  const [cash, receivable, method] = await Promise.all([
    tx.ledgerAccount.findFirst({ where: { ...scope, id: dr.ledgerAccountId } }),
    tx.ledgerAccount.findFirst({ where: { ...scope, id: cr.ledgerAccountId } }),
    tx.paymentMethod.findFirst({ where: { tenantId: scope.tenantId, code: dr.paymentMethodCode, status: 'ACTIVE', archivedAt: null, type: 'CASH', allowReceipts: true,
      requiresReferenceNumber: false, requiresBankAccount: false, requiresCashDrawer: false, requiresPosSession: false, requiresApproval: false, requiresClearance: false, requiresExternalConfirmation: false, isElectronic: false, allowOfflineCapture: false } })
  ])
  if (!method) return blocked('PAYMENT_METHOD_NOT_READY')
  if (!receivable || !cash || !receivable.requiresPartyAccount || receivable.type !== 'ASSET' || receivable.normalBalance !== 'DEBIT' || receivable.isCashAccount || cash.type !== 'ASSET' || cash.normalBalance !== 'DEBIT' || !cash.isCashAccount || cash.requiresPartyAccount ||
    [receivable,cash].some(a => a.status !== 'ACTIVE' || a.archivedAt || !a.isPostable || !a.allowAutomaticPosting || a.version >= 2147483647 || a.isBankAccount || a.isTaxAccount || a.requiresBankReconciliation || !ledgerSupportsCurrency(a,currencyCode,s.baseCurrencyCode))) return blocked('CASH_ACCOUNT_NOT_READY')
  return { blocker: null, period, dr, cr, receivable, cash, method,currentFx,
    fingerprint: digest([...(s.fx.reference?[s.fx.reference,s.fx.numerator.toString(),s.fx.denominator.toString(),currentFx.reference,currentFx.numerator.toString(),currentFx.denominator.toString()]:[]),s.invoice.id, s.invoice.version, s.total.toString(), s.paid.toString(), s.credited.toString(), s.outstanding.toString(), s.account.id, s.account.version, period.id, period.version, dr.id, dr.version, cr.id, cr.version, receivable.id, receivable.version, cash.id, cash.version, method.id, method.version]) } as const
}

function view(s: InvoiceState, c: Awaited<ReturnType<typeof configuration>>): SalesSettlementState {
  return { legalEntityId: s.branch.legalEntityId, branchId: s.branch.branchId, invoiceId: s.invoice.id, version: s.invoice.version,
    currencyCode: s.currencyCode, minorUnits: s.minorUnits, totalMinor: s.total.toString(), paidMinor: s.paid.toString(), creditedMinor:s.credited.toString(),customerCreditMinor:s.customerCredit.toString(), outstandingMinor: s.outstanding.toString(),
    cashAccountName: c.blocker === null ? c.cash.name : null,
    paymentMethodName: c.blocker === null ? c.method.name : null, allowPartial: s.outstanding > 0n && s.payments.length < 199 && s.invoice.allowPartialPayment && s.account.allowPartialSettlement && c.blocker === null && c.method.allowPartialPayment,
    configurationFingerprint: c.blocker === null && s.outstanding > 0n ? c.fingerprint : null, blocker: s.outstanding === 0n ? 'FULLY_PAID' : c.blocker }
}

export async function nextCodes(tx: Tx, s: InvoiceState): Promise<{ paymentCode: string; journalCode: string }> {
  const p = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(paymentCode,4) AS INTEGER)),0) AS TEXT) AS maximum FROM Payment WHERE tenantId=${s.scope.tenantId} AND legalEntityId=${s.scope.legalEntityId} AND branchId=${s.branch.branchId} AND paymentCode GLOB 'SR-*' AND length(substr(paymentCode,4)) BETWEEN 1 AND 12 AND substr(paymentCode,4) NOT GLOB '*[^0-9]*'`)
  const j = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(entryCode,5) AS INTEGER)),0) AS TEXT) AS maximum FROM JournalEntry WHERE tenantId=${s.scope.tenantId} AND legalEntityId=${s.scope.legalEntityId} AND entryCode GLOB 'SRJ-*' AND length(substr(entryCode,5)) BETWEEN 1 AND 12 AND substr(entryCode,5) NOT GLOB '*[^0-9]*'`)
  function code(prefix: string, value: string | undefined): string {
    if (!value || !/^\d{1,12}$/.test(value)) return fail()
    const next = BigInt(value)+1n
    if (next > 999999999999n) return fail()
    return `${prefix}-${next.toString().padStart(6,'0')}`
  }
  return { paymentCode: code('SR',p[0]?.maximum), journalCode: code('SRJ',j[0]?.maximum) }
}

function result(q: SalesSettlementRequest, p: PaymentWithProof): SalesSettlementResult {
  return { legalEntityId: q.legalEntityId, branchId: q.branchId, invoiceId: q.invoiceId, paymentId: p.id, paymentCode: p.paymentCode,
    journalCode: p.journalEntries[0].entryCode, currencyCode: q.currencyCode, amountMinor: p.amountMinor.toString(), idempotencyKey: q.idempotencyKey }
}

export const salesSettlementService = {
  async get(context: RpcContext, q: SalesSettlementScope, readVerifiedCredits?: SalesReceiptCreditReader): Promise<SalesSettlementState> {
    if (!isSalesSettlementScope(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorize(context,q), db = await connectDatabase()
    try { return await db.$transaction(async tx => {
      await requireScope(tx,actor,q)
      const s = await loadInvoice(tx,actor,q,readVerifiedCredits)
      return view(s,await configuration(tx,s,new Date()))
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }) } catch (error: unknown) { return accountingFailure(error) }
  },
  async post(context: RpcContext, q: SalesSettlementRequest, readVerifiedCredits?: SalesReceiptCreditReader): Promise<SalesSettlementResult> {
    if (!isSalesSettlementRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorize(context,q), db = await connectDatabase()
    try { return await db.$transaction(tx => postSalesSettlementInTransaction(tx,actor,q,readVerifiedCredits),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }) } catch (error: unknown) { return accountingFailure(error) }
  }
}

export async function postSalesSettlementInTransaction(tx: Tx, actor: SalesActor, q: SalesSettlementRequest, readVerifiedCredits?: SalesReceiptCreditReader, directSale = false, receiptMetadata?:{note:string;snapshot:string;reference?:string}): Promise<SalesSettlementResult> {
  if (!isSalesSettlementRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
  await requireScope(tx,actor,q)
  const s = await loadInvoice(tx,actor,q,readVerifiedCredits)
  const replay = await tx.payment.findFirst({ where: { tenantId: actor.tenantId, branchId: q.branchId, idempotencyKey: q.idempotencyKey }, include: proofInclude })
  if (replay) {
    if (replay.legalEntityId !== q.legalEntityId || replay.createdById !== actor.userId || replay.originDeviceId !== actor.deviceId || replay.amountMinor.toString() !== q.amountMinor ||
      q.version !== s.invoice.version || replay.currencyCode !== q.currencyCode || replay.approvalReference !== `LOCAL_OWNER_RECEIPT:${q.configurationFingerprint}` || replay.allocations[0]?.targetOutstandingBeforeMinor?.toString() !== q.expectedOutstandingMinor ||
      !verifyPayment(replay,q.invoiceId,s.customerId,s.account.id,s.account.ledgerAccountId ?? '',s.currencyCode,s.total)) return fail()
    return result(q,replay)
  }
  const now = new Date(), c = await configuration(tx,s,now), amount = BigInt(q.amountMinor)
  if (c.blocker !== null) throw new OperationFault('SALES_RECEIPT_BLOCKED',c.blocker)
  if (s.payments.length >= 200 || q.version !== s.invoice.version || q.currencyCode !== s.currencyCode || q.expectedOutstandingMinor !== s.outstanding.toString() || q.configurationFingerprint !== c.fingerprint ||
    amount > s.outstanding || ((s.payments.length >= 199 || !s.invoice.allowPartialPayment || !s.account.allowPartialSettlement || !c.method.allowPartialPayment) && amount !== s.outstanding)) return fail()
  if(!directSale){
    const {readPartyFinancialAccounts}=await import('../parties/parties.financial-account.service')
    const ledger=(await readPartyFinancialAccounts(tx,s.branch,[s.account.partyId])).get(s.account.partyId)?.find(a=>a.id===s.account.id)
    if(!ledger||amount>BigInt(ledger.balanceMinor))return fail()
  }
  return result(q, await writeReceipt(tx,actor,s,c,q,amount,now,false,receiptMetadata?.note,receiptMetadata?.snapshot,receiptMetadata?.reference))
}

export async function writeReceipt(tx: Tx, actor: SalesActor, s: InvoiceState,
  c: Extract<Awaited<ReturnType<typeof configuration>>, {blocker:null}>, q: SalesSettlementRequest,
  amount: bigint, now: Date, onAccount = false, note?: string, snapshot?: string, reference?:string): Promise<PaymentWithProof> {
  const { scope, branch, account, invoice, currencyCode } = s
  // Receipt in the invoice currency is a transfer of the historical carrying
  // amount. Use cumulative rounding for partial receipts, not a new FX guess.
  if(onAccount&&s.fx.reference)throw new RpcFault('SALES_RECEIPT_BLOCKED')
  const baseAmount=onAccount?convertSalesMinor(amount,s.fx):s.outstanding>0n?(amount*s.bookOutstanding+s.outstanding/2n)/s.outstanding:0n
  if(baseAmount<=0n||baseAmount>MAX||!onAccount&&amount<s.outstanding&&baseAmount>=s.bookOutstanding)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  const carrying=s.fx.reference?{...s.fx,...ratio(baseAmount,amount)}:s.fx
  const cashBase=convertSalesMinor(amount,c.currentFx),diff=cashBase-baseAmount
  if(cashBase<=0n||baseAmount>MAX||cashBase>MAX)return fail()
  const fxLedger=diff!==0n?await (await import('../payments/payments.party-settlements.posting')).prepareFx(tx,actor,branch,diff>0n,now):null
  const lineCount=fxLedger?3:2,baseTotal=cashBase>baseAmount?cashBase:baseAmount
  const codes = await nextCodes(tx,s)
  const actorFields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  const approvalReference = `LOCAL_OWNER_RECEIPT:${q.configurationFingerprint}`
  const p = await tx.payment.create({ data: { ...branch, ...actorFields, paymentCode: codes.paymentCode, partyId: s.customerId, partyCodeSnapshot: s.party.code, partyNameSnapshot: s.party.displayName, partyAccountId: account.id,
    paymentMethodId: c.method.id, paymentMethodCodeSnapshot: c.method.code, paymentMethodNameSnapshot: c.method.name, partyAccountCodeSnapshot: account.accountCode,
    direction: 'RECEIPT', status: 'POSTED', source: onAccount ? 'SYSTEM' : 'SALES_INVOICE', settlementStatus: 'NOT_REQUIRED', currencyCode, amountMinor: amount,
    allocatedAmountMinor: onAccount ? 0n : amount, unallocatedAmountMinor: onAccount ? amount : 0n, sourceDocumentType: onAccount ? 'CUSTOMER_ACCOUNT' : 'SALES_INVOICE', sourceDocumentId: onAccount ? account.id : invoice.id, description: note ?? null, internalNotes: snapshot ?? null,referenceNumber:reference??null,
    idempotencyKey: q.idempotencyKey, paymentDate: now, effectiveAt: now, lastAllocatedAt: onAccount ? null : now,
    isSystemGenerated: true, requiresApproval: true, approvedAt: now, approvedById: actor.userId, approvalReference, postedAt: now, postedById: actor.userId } })
  const allocation = onAccount ? null : await tx.paymentAllocation.create({ data: { ...branch, ...actorFields, paymentId: p.id, partyAccountId: account.id, currencyCode,
    allocationKey: 'INVOICE', allocationNumber: 1, kind: 'APPLY', status: 'POSTED', targetType: 'SALES_INVOICE', salesInvoiceId: invoice.id,
    amountMinor: amount, targetDocumentNumberSnapshot: invoice.invoiceCode, targetDocumentDateSnapshot: invoice.invoiceDate, targetCurrencyCodeSnapshot: currencyCode,
    targetTotalMinorSnapshot: s.total, targetOutstandingBeforeMinor: s.outstanding, targetOutstandingAfterMinor: s.outstanding-amount,
    paymentAmountMinorSnapshot: amount, paymentUnallocatedBeforeMinor: amount, paymentUnallocatedAfterMinor: 0n, allocatedById: actor.userId,
    postedById: actor.userId, allocatedAt: now, postedAt: now, effectiveAt: now, sourceDocumentType: 'SALES_INVOICE', sourceDocumentId: invoice.id } })
  const j = await tx.journalEntry.create({ data: { ...branch, ...actorFields, accountingPeriodId: c.period.id, baseCurrencyCode: s.baseCurrencyCode, entryCode: codes.journalCode,
    type: 'AUTOMATIC', status: 'POSTED', sourceType: 'PAYMENT', paymentId: p.id, sourceDocumentId: p.id, sourceDocumentNumber: p.paymentCode, sourceAggregateVersion: p.version,
    description: p.paymentCode, accountingDate: now, documentDate: now, effectiveAt: now, baseDebitMinor: baseTotal, baseCreditMinor: baseTotal, lineCount, postedLineCount: lineCount,
    sourceCurrencyTotalsSnapshot: [{ currencyCode, totalMinor: amount.toString() }], isSystemGenerated: true, requiresApproval: true,
    postingRuleSetKey: c.dr.ruleSetKey, postingRuleVersion: c.dr.ruleVersion, calculationHash: q.configurationFingerprint,
    idempotencyKey: `sales-receipt-post:${p.id}`, approvedAt: now, approvedById: actor.userId, approvalReference, postedAt: now, postedById: actor.userId } })
  const entries = [{ ledger: c.cash, rule: c.dr, party: null, code: null, debit: amount, credit: 0n, key: 'CASH' },
    { ledger: c.receivable, rule: c.cr, party: account.id, code: account.accountCode, debit: 0n, credit: amount, key: 'RECEIVABLE' }]
  const lines = await tx.journalLine.createMany({ data: entries.map((e,i) => ({ ...scope, journalEntryId: j.id, ledgerAccountId: e.ledger.id, partyAccountId: e.party,
    currencyCode, lineKey: e.key, lineNumber: i+1, source: 'POSTING_RULE' as const, debitMinor: e.debit, creditMinor: e.credit, baseDebitMinor: e.debit>0n?cashBase:0n, baseCreditMinor: e.credit>0n?baseAmount:0n, ...salesFxFields(e.key==='CASH'?c.currentFx:carrying,e.key==='CASH'?SALES_FX_SOURCE:SALES_CARRY_SOURCE),
    accountCodeSnapshot: e.ledger.code, accountNameSnapshot: e.ledger.name, accountTypeSnapshot: e.ledger.type, normalBalanceSnapshot: e.ledger.normalBalance,
    partyAccountCodeSnapshot: e.code, sourceDocumentType: 'PAYMENT', sourceDocumentId: p.id, postingRuleId: e.rule.id, postingRuleSetKey: e.rule.ruleSetKey, postingRuleVersion: e.rule.ruleVersion,
    isSystemGenerated: true, createdById: actor.userId, originDeviceId: actor.deviceId })) })
  if (lines.count !== 2) return fail()
  if(fxLedger){
    const debit=diff<0n?-diff:0n,credit=diff>0n?diff:0n
    await tx.journalLine.create({data:{...scope,journalEntryId:j.id,ledgerAccountId:fxLedger.id,currencyCode:s.baseCurrencyCode,lineKey:'FX',lineNumber:3,source:'SYSTEM',
      debitMinor:debit,creditMinor:credit,baseDebitMinor:debit,baseCreditMinor:credit,accountCodeSnapshot:fxLedger.code,accountNameSnapshot:fxLedger.name,
      accountTypeSnapshot:fxLedger.type,normalBalanceSnapshot:fxLedger.normalBalance,sourceDocumentType:'PAYMENT',sourceDocumentId:p.id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})
    if((await tx.ledgerAccount.updateMany({where:{...scope,id:fxLedger.id,version:fxLedger.version,status:'ACTIVE'},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  }
  const periodChanged = await tx.accountingPeriod.updateMany({ where: { ...scope, id: c.period.id, version: c.period.version, status: 'OPEN', allowAutomaticPosting: true }, data: {
    expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: j.id, lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  const receivableChanged = await tx.partyAccount.updateMany({ where: { ...scope, id: account.id, version: account.version, status: 'ACTIVE' }, data: { lastActivityAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  for (const e of entries) {
    const changed = await tx.ledgerAccount.updateMany({ where: { ...scope, id: e.ledger.id, version: e.ledger.version, status: 'ACTIVE', allowAutomaticPosting: true }, data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) return fail()
  }
  if (periodChanged.count !== 1 || receivableChanged.count !== 1) return fail()
  const proof = await tx.payment.findFirst({ where: { ...branch, id: p.id }, include: proofInclude })
  if (!proof) return fail()
  const hash = onAccount ? accountReceiptHash(proof) : paymentHash(proof)
  const changed = await tx.journalEntry.updateMany({ where: { ...scope, id: j.id, postingHash: null, status: 'POSTED' }, data: { postingHash: hash } })
  if (changed.count !== 1) return fail()
  for (const event of [{ resourceType: 'PAYMENT' as const, actionCode: 'SALES_RECEIPT_POST', id: p.id }, ...(allocation ? [{ resourceType: 'PAYMENT_ALLOCATION' as const, actionCode: 'SALES_RECEIPT_ALLOCATE', id: allocation.id }] : []), { resourceType: 'JOURNAL_ENTRY' as const, actionCode: 'SALES_RECEIPT_JOURNAL_POST', id: j.id }]) {
    await appendSalesReceiptAudit(tx,actor,{ legalEntityId: q.legalEntityId, branchId: q.branchId, resourceType: event.resourceType, actionCode: event.actionCode,
      before: null, after: { id: event.id, status: 'POSTED', version: 1 }, changedFields: ['status','amountMinor'], lineFingerprint: hash, financialPosting: true })
  }
  const saved = await tx.payment.findFirst({ where: { ...branch, id: p.id }, include: proofInclude })
  if (!saved || (onAccount ? !verifyAccountReceipt(saved, account.id, s.customerId, c.receivable.id, currencyCode) : !verifyPayment(saved,invoice.id,s.customerId,account.id,c.receivable.id,currencyCode,s.total))) return fail()
  return saved
}


export function accountReceiptHash(p: PaymentWithProof): string {
  const j=p.journalEntries[0]
  if(!j) return fail()
  return digest(['customer-account-receipt-v1',p.id,p.tenantId,p.legalEntityId,p.branchId,p.partyId,p.partyAccountId,p.sourceDocumentId,p.paymentCode,p.currencyCode,p.amountMinor.toString(),p.paymentMethodId,p.idempotencyKey,p.approvalReference,p.postedAt?.toISOString(),p.postedById,p.description,p.internalNotes,p.partyNameSnapshot,p.partyCodeSnapshot,j.id,j.entryCode,j.accountingPeriodId,j.postedAt?.toISOString(),j.postingRuleSetKey,j.postingRuleVersion,[...j.lines].sort((a,b)=>a.lineNumber-b.lineNumber).map(l=>[l.id,l.lineNumber,l.lineKey,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),l.postingRuleId,...(l.currencyCode!==j.baseCurrencyCode?salesFxProof(l):[])])])
}
export function verifyAccountReceipt(p: PaymentWithProof, accountId:string, customerId:string, ledgerId:string, currency:string):boolean {
  const j=p.journalEntries[0], dr=j?.lines.find(l=>l.lineNumber===1), cr=j?.lines.find(l=>l.lineNumber===2)
  return p.status==='POSTED' && p.source==='SYSTEM' && p.sourceDocumentType==='CUSTOMER_ACCOUNT' && p.sourceDocumentId===accountId && p.partyAccountId===accountId && p.partyId===customerId && p.currencyCode===currency && p.direction==='RECEIPT' && p.settlementStatus==='NOT_REQUIRED' && p.amountMinor>0n && p.allocatedAmountMinor===0n && p.unallocatedAmountMinor===p.amountMinor && p.allocations.length===0 && !p.isAdvancePayment && !p.bankAccountId && !p.posSessionId && !p.posTerminalId && !p.requiresClearance && !p.reversedAt && !p.voidedAt && !p.reversesPaymentId && p.feeAmountMinor===0n && !!p.postedAt && !!p.postedById && p.approvedById===p.postedById && !!p.approvedAt && !!p.approvalReference?.startsWith('LOCAL_OWNER_RECEIPT:') && p.journalEntries.length===1 && !!j && j.status==='POSTED' && j.sourceType==='PAYMENT' && j.paymentId===p.id && j.sourceDocumentId===p.id && j.tenantId===p.tenantId && j.legalEntityId===p.legalEntityId && j.branchId===p.branchId && inspectJournalIntegrityTotals(j).balanced && j.lineCount===2 && j.postedLineCount===2 && j.lines.length===2 && !j.reversedAt && !j.reversesJournalEntryId && !!j.postedAt && j.postedById===p.postedById && j.approvalReference===p.approvalReference && !!dr && !!cr && dr.lineKey==='CASH' && cr.lineKey==='RECEIVABLE' && dr.partyAccountId===null && cr.partyAccountId===accountId && cr.ledgerAccountId===ledgerId && dr.ledgerAccountId!==ledgerId && dr.debitMinor===p.amountMinor && dr.creditMinor===0n && cr.creditMinor===p.amountMinor && cr.debitMinor===0n && j.lines.every(l=>l.tenantId===p.tenantId&&l.legalEntityId===p.legalEntityId&&l.currencyCode===currency&&!!journalSalesFx(l,j.baseCurrencyCode)&&l.sourceDocumentId===p.id&&l.sourceDocumentType==='PAYMENT'&&!!l.postingRuleId) && j.postingHash===accountReceiptHash(p)
}
