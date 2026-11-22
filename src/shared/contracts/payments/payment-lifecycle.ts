// src\shared\contracts\payments\payment-lifecycle.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentId,
  isPaymentVersion, isPaymentCode } from './payment-common'
import type { PaymentBranchScope, PaymentStatus } from './payment-common'
export const PAYMENT_LIFECYCLE_METHODS = {
  READINESS: 'payments.lifecycle.readiness', CANCEL_DRAFT: 'payments.lifecycle.cancel-draft'
} as const
export interface PaymentLifecycleReadinessRequest extends PaymentBranchScope {
  readonly paymentId: string
}
export interface PaymentCancelDraftRequest extends PaymentLifecycleReadinessRequest {
  readonly version: number
  readonly reasonCode: string
}
export interface PaymentLifecycleReadiness {
  readonly paymentId: string
  readonly status: PaymentStatus
  readonly direction: 'RECEIPT' | 'DISBURSEMENT'
  readonly version: number
  readonly canCancelDraft: boolean
  readonly canPostNow: false
  readonly postingPerformed: false
  readonly blockers: readonly string[]
}
export interface PaymentLifecycleCancelResult {
  readonly paymentId: string
  readonly status: 'CANCELLED'
  readonly version: number
  readonly cancelledAt: string
  readonly postingPerformed: false
}
export const isPaymentLifecycleReadinessRequest =
  (v: unknown): v is PaymentLifecycleReadinessRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId']) &&
    isPaymentScope(v) && isPaymentId(v.paymentId)
export const isPaymentCancelDraftRequest =
  (v: unknown): v is PaymentCancelDraftRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId',
      'version', 'reasonCode']) && isPaymentScope(v) && isPaymentId(v.paymentId) &&
    isPaymentVersion(v.version) && isPaymentCode(v.reasonCode)
