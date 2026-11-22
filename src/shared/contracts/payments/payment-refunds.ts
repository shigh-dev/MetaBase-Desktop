// src\shared\contracts\payments\payment-refunds.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentId } from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest, PaymentPageResult } from './payment-common'
export const PAYMENT_REFUND_METHODS = {
  LIST: 'payments.refunds.list', REVIEW: 'payments.refunds.review'
} as const
export const PAYMENT_REFUND_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PROCESSING', 'POSTED',
  'FAILED', 'REJECTED', 'CANCELLED'
] as const
export type PaymentRefundStatus = typeof PAYMENT_REFUND_STATUSES[number]
export type PaymentReturnKind = 'SALES_RETURN' | 'PURCHASE_RETURN'
export interface PaymentRefundListRequest extends PaymentPageRequest {
  readonly status?: PaymentRefundStatus
}
export interface PaymentRefundReviewRequest extends PaymentBranchScope {
  readonly originalPaymentId: string
  readonly returnType: PaymentReturnKind
  readonly returnId: string
}
export interface PaymentRefundRecord extends PaymentBranchScope {
  readonly id: string
  readonly originalPaymentId: string | null
  readonly refundCode: string
  readonly source: string
  readonly status: PaymentRefundStatus
  readonly currencyCode: string
  readonly amountMinor: string
  readonly salesReturnId: string | null
  readonly purchaseReturnId: string | null
  readonly version: number
  readonly postedAt: string | null
}
export type PaymentRefundListResult = PaymentPageResult<PaymentRefundRecord>
export interface PaymentRefundReview {
  readonly originalPaymentId: string
  readonly returnId: string
  readonly returnType: PaymentReturnKind
  readonly currencyCode: string
  readonly originalPaymentAmountMinor: string
  readonly activeRefundReservationsMinor: string
  readonly postedRefundsMinor: string
  readonly maximumUnreservedMinor: string
  readonly originalPaymentPosted: boolean
  readonly returnPosted: boolean
  readonly sourceInvoiceLinked: boolean
  readonly canCreateRefundNow: false
  readonly postingPerformed: false
  readonly blockers: readonly string[]
}
export const isPaymentRefundListRequest = (value: unknown): value is PaymentRefundListRequest =>
  isPaymentObject(value) && paymentKeys(value, ['legalEntityId', 'branchId',
    'page', 'pageSize'], ['status']) && isPaymentPage(value) &&
  (value.status === undefined || PAYMENT_REFUND_STATUSES.some(s => s === value.status))
export const isPaymentRefundReviewRequest = (value: unknown): value is PaymentRefundReviewRequest =>
  isPaymentObject(value) && paymentKeys(value, ['legalEntityId', 'branchId',
    'originalPaymentId', 'returnType', 'returnId']) && isPaymentScope(value) &&
  isPaymentId(value.originalPaymentId) && isPaymentId(value.returnId) &&
  (value.returnType === 'SALES_RETURN' || value.returnType === 'PURCHASE_RETURN')
