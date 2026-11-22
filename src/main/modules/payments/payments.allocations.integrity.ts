// src\main\modules\payments\payments.allocations.integrity.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { invoiceCurrencyTotals } from '../purchasing/purchasing.invoices.data'
import type { PaymentAllocationPreviewRequest, PaymentAllocationPreview } from
  '../../../shared/contracts/payments/payment-allocations'
type Tx = Prisma.TransactionClient
const MAX = 9223372036854775807n
export async function requireAllocationPreview(tx: Tx, tenantId: string,
  input: PaymentAllocationPreviewRequest): Promise<PaymentAllocationPreview> {
  const where = { tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId }
  const payment = await tx.payment.findFirst({ where: { ...where,
    id: input.paymentId, status: 'POSTED', postedAt: { not: null } }, select: {
      id: true, partyId: true, partyAccountId: true, direction: true,
      source: true, sourceDocumentId: true, sourceDocumentType: true,
      currencyCode: true, amountMinor: true, allocatedAmountMinor: true,
      unallocatedAmountMinor: true, version: true, bankAccountId: true,
      posSessionId: true, reversesPaymentId: true
    } })
  if (!payment || payment.version !== input.paymentVersion || !payment.partyId ||
    !payment.partyAccountId || payment.source !== input.targetType ||
    payment.sourceDocumentType !== input.targetType ||
    payment.sourceDocumentId !== input.targetId || payment.posSessionId ||
    payment.bankAccountId || payment.reversesPaymentId ||
    payment.allocatedAmountMinor < 0n || payment.unallocatedAmountMinor < 0n ||
    payment.amountMinor <= 0n || payment.amountMinor > MAX ||
    payment.allocatedAmountMinor > payment.amountMinor) {
    throw new RpcFault('CONFLICT')
  }
  const direction = input.targetType === 'SALES_INVOICE' ? 'RECEIPT' : 'DISBURSEMENT'
  if (payment.direction !== direction) throw new RpcFault('CONFLICT')
  const [refunds, reversals] = await Promise.all([
    tx.refund.count({ where: { ...where, originalPaymentId: payment.id,
      status: { notIn: ['CANCELLED', 'FAILED', 'REJECTED'] } } }),
    tx.payment.count({ where: { ...where, reversesPaymentId: payment.id,
      status: { notIn: ['CANCELLED', 'VOIDED', 'FAILED'] } } })
  ])
  if (refunds || reversals) throw new RpcFault('CONFLICT')
  const account = await tx.partyAccount.findFirst({ where: { tenantId,
    legalEntityId: input.legalEntityId, id: payment.partyAccountId,
    partyId: payment.partyId, currencyCode: payment.currencyCode,
    status: 'ACTIVE', accountType: direction === 'RECEIPT' ? 'RECEIVABLE' : 'PAYABLE' },
    select: { id: true } })
  if (!account) throw new RpcFault('CONFLICT')
  const paymentLedger = await tx.paymentAllocation.findMany({ where: {
    ...where, paymentId: payment.id, status: 'POSTED'
  }, select: { kind: true, amountMinor: true, currencyCode: true,
    targetType: true, partyAccountId: true }, take: 10001 })
  if (paymentLedger.length > 10000) throw new RpcFault('CONFLICT')
  let net = 0n
  for (const item of paymentLedger) {
    if (item.kind !== 'APPLY' || item.amountMinor <= 0n ||
      item.currencyCode !== payment.currencyCode ||
      item.targetType !== input.targetType || item.partyAccountId !== account.id) {
      throw new RpcFault('CONFLICT')
    }
    net += item.amountMinor
    if (net < 0n || net > MAX) throw new RpcFault('CONFLICT')
  }
  if (net !== payment.allocatedAmountMinor || payment.unallocatedAmountMinor !==
    payment.amountMinor - net) throw new RpcFault('CONFLICT')
  let targetAmount: bigint
  if (input.targetType === 'SALES_INVOICE') {
    const invoice = await tx.salesInvoice.findFirst({ where: {
      ...where, id: input.targetId, status: 'POSTED', postedAt: { not: null },
      customerPartyId: payment.partyId, source: { not: 'POS' }
    }, select: { currencyTotals: { select: {
      currencyCode: true, totalAmountMinor: true, isFinalized: true, finalizedAt: true
    } } } })
    const total = invoice?.currencyTotals.find(r => r.currencyCode === payment.currencyCode)
    if (!invoice || invoice.currencyTotals.length !== 1 || !total ||
      !total.isFinalized || !total.finalizedAt) throw new RpcFault('CONFLICT')
    targetAmount = total.totalAmountMinor
  } else {
    const invoice = await tx.purchaseInvoice.findFirst({ where: {
      ...where, id: input.targetId, status: 'POSTED', postedAt: { not: null },
      supplierPartyId: payment.partyId, source: 'GOODS_RECEIPT'
    }, select: { currencyTotalsSnapshot: true, expectedLineCount: true,
      postedLineCount: true } })
    if (!invoice || invoice.expectedLineCount < 1 ||
      invoice.postedLineCount !== invoice.expectedLineCount) throw new RpcFault('CONFLICT')
    const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
    const total = totals.find(item => item.currencyCode === payment.currencyCode)
    if (!total) throw new RpcFault('CONFLICT')
    targetAmount = BigInt(total.totalMinor)
  }
  if (targetAmount <= 0n || targetAmount > MAX) throw new RpcFault('CONFLICT')
  const targetFilter = input.targetType === 'SALES_INVOICE' ?
    { salesInvoiceId: input.targetId } : { purchaseInvoiceId: input.targetId }
  const targetLedger = await tx.paymentAllocation.findMany({ where: {
    ...where, ...targetFilter, targetType: input.targetType, status: 'POSTED',
    currencyCode: payment.currencyCode
  }, select: { kind: true, amountMinor: true, partyAccountId: true,
    payment: { select: { status: true, postedAt: true, partyId: true,
      partyAccountId: true, direction: true, currencyCode: true } } }, take: 10001 })
  if (targetLedger.length > 10000) throw new RpcFault('CONFLICT')
  let targetAllocated = 0n
  for (const item of targetLedger) {
    if (item.kind !== 'APPLY' || item.amountMinor <= 0n ||
      item.partyAccountId !== account.id ||
      item.payment.status !== 'POSTED' || !item.payment.postedAt ||
      item.payment.partyId !== payment.partyId ||
      item.payment.partyAccountId !== account.id ||
      item.payment.direction !== direction ||
      item.payment.currencyCode !== payment.currencyCode) throw new RpcFault('CONFLICT')
    targetAllocated += item.amountMinor
    if (targetAllocated < 0n || targetAllocated > MAX) throw new RpcFault('CONFLICT')
  }
  const outstanding = targetAmount - targetAllocated
  const requested = BigInt(input.amountMinor)
  const available = payment.amountMinor - net
  if (outstanding <= 0n || available <= 0n || requested > outstanding ||
    requested > available) throw new RpcFault('CONFLICT')
  return { paymentId: payment.id, targetId: input.targetId,
    targetType: input.targetType, currencyCode: payment.currencyCode,
    paymentAvailableMinor: available.toString(),
    targetOutstandingMinor: outstanding.toString(),
    requestedAmountMinor: requested.toString(), canCreateDraft: true,
    canPostNow: false, postingPerformed: false }
}
