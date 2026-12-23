// src\main\modules\payments\payments.refunds.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeSalesReturn, SALES_RETURNS_PERMISSIONS } from
  '../sales-returns/sales-returns.access'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  '../purchase-returns/purchase-returns.permission-definitions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  '../purchasing/purchasing.permission-definitions'
import { paymentFailure } from './payments.methods.service'
import { isPaymentRefundListRequest, isPaymentRefundReviewRequest } from
  '../../../shared/contracts/payments/payment-refunds'
import type { PaymentRefundListRequest, PaymentRefundListResult,
  PaymentRefundReviewRequest, PaymentRefundReview } from
  '../../../shared/contracts/payments/payment-refunds'
const MAX = 9223372036854775807n
const selected = { id: true, legalEntityId: true, branchId: true,
  originalPaymentId: true, refundCode: true, source: true, status: true,
  currencyCode: true, amountMinor: true, salesReturnId: true,
  purchaseReturnId: true, version: true, postedAt: true
} as const satisfies Prisma.RefundSelect
const toRecord = (r: Prisma.RefundGetPayload<{ select: typeof selected }>) => ({
  id: r.id, legalEntityId: r.legalEntityId, branchId: r.branchId,
  originalPaymentId: r.originalPaymentId, refundCode: r.refundCode,
  source: r.source, status: r.status, currencyCode: r.currencyCode,
  amountMinor: r.amountMinor.toString(), salesReturnId: r.salesReturnId,
  purchaseReturnId: r.purchaseReturnId, version: r.version,
  postedAt: r.postedAt?.toISOString() ?? null
})
export const paymentRefundsService = {
  async list(context: RpcContext, input: PaymentRefundListRequest): Promise<PaymentRefundListResult> {
    if (!isPaymentRefundListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.REFUNDS_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, ...(input.status ? { status: input.status } : {}) }
    try {
      const [total, rows] = await Promise.all([
        db.refund.count({ where }), db.refund.findMany({ where, select: selected,
          orderBy: [{ refundDate: 'desc' }, { id: 'desc' }],
          take: input.pageSize, skip: (input.page - 1) * input.pageSize })
      ])
      return { items: rows.map(toRecord), page: input.page, pageSize: input.pageSize, total }
    } catch (error: unknown) { return paymentFailure(error) }
  },
  async review(context: RpcContext, input: PaymentRefundReviewRequest):
    Promise<PaymentRefundReview> {
    if (!isPaymentRefundReviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.REFUNDS_MANAGE,
      input.legalEntityId, input.branchId)
    if (input.returnType === 'SALES_RETURN') {
      await authorizeSalesReturn(context, input, false)
      await authorizeFeatureOperation(context, SALES_RETURNS_PERMISSIONS.REFUND,
        { scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId })
    } else {
      await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,
        input.legalEntityId, input.branchId)
      await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
        input.legalEntityId, input.branchId)
    }
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId }
        const payment = await tx.payment.findFirst({ where: {
          ...where, id: input.originalPaymentId
        }, select: { id: true, amountMinor: true, currencyCode: true, status: true,
          direction: true, postedAt: true, postedById: true, partyId: true,
          source: true, sourceDocumentId: true, sourceDocumentType:true, posSessionId: true,
          bankAccountId: true, reversesPaymentId: true } })
        if (!payment) throw new RpcFault('INVALID_REQUEST')
        if(payment.sourceDocumentType==='PARTY_SETTLEMENT_V1')throw new RpcFault('CONFLICT')
        if (payment.amountMinor <= 0n || payment.amountMinor > MAX) throw new RpcFault('CONFLICT')
        const blockers = new Set<string>(['SOURCE_OWNED_REFUND_POSTING_UNAVAILABLE',
          'APPROVAL_AND_ACCOUNTING_EVIDENCE_NOT_VERIFIED'])
        const originalPaymentPosted = payment.status === 'POSTED' &&
          !!payment.postedAt && !!payment.postedById
        if (!originalPaymentPosted) blockers.add('ORIGINAL_PAYMENT_NOT_POSTED')
        if (payment.posSessionId || payment.bankAccountId || payment.reversesPaymentId) {
          blockers.add('PAYMENT_SETTLEMENT_OR_POS_BOUNDARY_UNAVAILABLE')
        }
        const expectedDirection = input.returnType === 'SALES_RETURN' ?
          'RECEIPT' : 'DISBURSEMENT'
        const expectedSource = input.returnType === 'SALES_RETURN' ?
          'SALES_INVOICE' : 'PURCHASE_INVOICE'
        if (payment.direction !== expectedDirection || payment.source !== expectedSource ||
          !payment.partyId) blockers.add('ORIGINAL_PAYMENT_SOURCE_MISMATCH')
        const document = input.returnType === 'SALES_RETURN' ?
          await tx.salesReturn.findFirst({ where: { ...where, id: input.returnId },
            select: { status: true, postedAt: true, postedById: true,
              originalSalesInvoiceId: true, customerPartyId: true } }) :
          await tx.purchaseReturn.findFirst({ where: { ...where, id: input.returnId },
            select: { status: true, postedAt: true, postedById: true,
              originalPurchaseInvoiceId: true, supplierPartyId: true } })
        if (!document) throw new RpcFault('INVALID_REQUEST')
        const returnPosted = document.status === 'POSTED' &&
          !!document.postedAt && !!document.postedById
        if (!returnPosted) blockers.add('SOURCE_RETURN_NOT_POSTED')
        const invoiceId = input.returnType === 'SALES_RETURN' ?
          ('originalSalesInvoiceId' in document ? document.originalSalesInvoiceId : null) :
          ('originalPurchaseInvoiceId' in document ? document.originalPurchaseInvoiceId : null)
        const partyId = 'customerPartyId' in document ? document.customerPartyId :
          'supplierPartyId' in document ? document.supplierPartyId : null
        if (!partyId || partyId !== payment.partyId || !invoiceId ||
          payment.sourceDocumentId !== invoiceId) {
          blockers.add('RETURN_ORIGINAL_DOCUMENT_MISMATCH')
        }
        const allocation = invoiceId ? await tx.paymentAllocation.findFirst({ where: {
          ...where, paymentId: payment.id, status: 'POSTED', kind: 'APPLY',
          targetType: expectedSource, ...(input.returnType === 'SALES_RETURN' ?
            { salesInvoiceId: invoiceId } : { purchaseInvoiceId: invoiceId })
        }, select: { id: true, currencyCode: true } }) : null
        const sourceInvoiceLinked = !!allocation &&
          allocation.currencyCode === payment.currencyCode &&
          partyId === payment.partyId && payment.sourceDocumentId === invoiceId
        if (!sourceInvoiceLinked) blockers.add('ORIGINAL_PAYMENT_ALLOCATION_MISSING')
        const refunds = await tx.refund.findMany({ where: {
          ...where, originalPaymentId: payment.id
        }, select: { status: true, amountMinor: true, currencyCode: true,
          postedAt: true, postedById: true }, take: 10001 })
        if (refunds.length > 10000) throw new RpcFault('CONFLICT')
        let active = 0n
        let posted = 0n
        for (const item of refunds) {
          if (item.amountMinor <= 0n || item.amountMinor > MAX ||
            item.currencyCode !== payment.currencyCode ||
            (item.status === 'POSTED' ? !item.postedAt || !item.postedById :
              Boolean(item.postedAt || item.postedById))) throw new RpcFault('CONFLICT')
          if (item.status === 'CANCELLED' || item.status === 'FAILED' ||
            item.status === 'REJECTED') continue
          active += item.amountMinor
          if (item.status === 'POSTED') posted += item.amountMinor
          if (active > MAX || posted > MAX) throw new RpcFault('CONFLICT')
        }
        if (active > payment.amountMinor) blockers.add('REFUND_OVER_ORIGINAL_AMOUNT')
        const revisions = await tx.payment.count({ where: { ...where,
          reversesPaymentId: payment.id, status: { notIn: ['CANCELLED', 'VOIDED', 'FAILED'] }
        } })
        if (revisions > 0) blockers.add('PAYMENT_REVERSAL_EXISTS')
        const safe = blockers.size === 2 && originalPaymentPosted && returnPosted &&
          sourceInvoiceLinked && active <= payment.amountMinor
        return { originalPaymentId: payment.id, returnId: input.returnId,
          returnType: input.returnType, currencyCode: payment.currencyCode,
          originalPaymentAmountMinor: payment.amountMinor.toString(),
          activeRefundReservationsMinor: active.toString(),
          postedRefundsMinor: posted.toString(),
          maximumUnreservedMinor: safe ? (payment.amountMinor - active).toString() : '0',
          originalPaymentPosted, returnPosted, sourceInvoiceLinked,
          canCreateRefundNow: false, postingPerformed: false,
          blockers: [...blockers] }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
