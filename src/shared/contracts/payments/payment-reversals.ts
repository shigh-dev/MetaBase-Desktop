// src\shared\contracts\payments\payment-reversals.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentId } from './payment-common'
import type { PaymentBranchScope } from './payment-common'
export const PAYMENT_REVERSAL_METHODS = {
  REVIEW: 'payments.reversals.review'
} as const
export interface PaymentReversalReviewRequest extends PaymentBranchScope {
  readonly paymentId: string
}
export interface PaymentReversalReview {
  readonly paymentId: string
  readonly paymentStatus: string
  readonly paymentVersion: number
  readonly currencyCode: string
  readonly amountMinor: string
  readonly existingReversalCount: number
  readonly refundCount: number
  readonly postedAllocationCount: number
  readonly posBound: boolean
  readonly canReverseNow: false
  readonly reversalPerformed: false
  readonly blockers: readonly string[]
  readonly canRequestPartyCorrection?:boolean
}
export const isPaymentReversalReviewRequest =
  (value: unknown): value is PaymentReversalReviewRequest =>
    isPaymentObject(value) && paymentKeys(value,
      ['legalEntityId', 'branchId', 'paymentId']) &&
    isPaymentScope(value) && isPaymentId(value.paymentId)
