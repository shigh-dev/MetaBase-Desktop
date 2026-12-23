// src\shared\contracts\payments\payment-allocations.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentId, isPaymentCode, isPaymentMinor, isPaymentKey, isPaymentVersion
} from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest,
  PaymentPageResult } from './payment-common'
export const PAYMENT_ALLOCATION_METHODS = {
  LIST: 'payments.allocations.list', PREVIEW: 'payments.allocations.preview',
  CREATE_DRAFT: 'payments.allocations.create-draft'
} as const
export type PaymentAllocationInvoiceTarget = 'SALES_INVOICE' | 'PURCHASE_INVOICE'
export type PaymentAllocationReadTarget = PaymentAllocationInvoiceTarget | 'PARTY_OPENING' | 'PARTY_PAYMENT'
export interface PaymentAllocationListRequest extends PaymentPageRequest {
  readonly paymentId: string
}
export interface PaymentAllocationPreviewRequest extends PaymentBranchScope {
  readonly paymentId: string
  readonly paymentVersion: number
  readonly targetType: PaymentAllocationInvoiceTarget
  readonly targetId: string
  readonly amountMinor: string
}
export interface PaymentAllocationDraftRequest extends PaymentAllocationPreviewRequest {
  readonly allocationKey: string
  readonly idempotencyKey: string
}
export interface PaymentAllocationPreview {
  readonly paymentId: string
  readonly targetId: string
  readonly targetType: PaymentAllocationInvoiceTarget
  readonly currencyCode: string
  readonly paymentAvailableMinor: string
  readonly targetOutstandingMinor: string
  readonly requestedAmountMinor: string
  readonly canCreateDraft: true
  readonly canPostNow: false
  readonly postingPerformed: false
}
export interface PaymentAllocationRecord {
  readonly id: string
  readonly paymentId: string
  readonly targetType: PaymentAllocationReadTarget
  readonly targetId: string
  readonly currencyCode: string
  readonly allocationKey: string
  readonly allocationNumber: number
  readonly kind: 'APPLY' | 'REVERSE'
  readonly status: 'DRAFT' | 'POSTED' | 'CANCELLED'
  readonly amountMinor: string
  readonly version: number
  readonly allocatedAt: string
  readonly postedAt: string | null
  readonly postingPerformed: boolean
}
export type PaymentAllocationListResult = PaymentPageResult<PaymentAllocationRecord>
const isTarget = (v: unknown): v is PaymentAllocationInvoiceTarget =>
  v === 'SALES_INVOICE' || v === 'PURCHASE_INVOICE'
export const isPaymentAllocationListRequest =
  (v: unknown): v is PaymentAllocationListRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'page',
      'pageSize', 'paymentId']) && isPaymentPage(v) && isPaymentId(v.paymentId)
export const isPaymentAllocationPreviewRequest =
  (v: unknown): v is PaymentAllocationPreviewRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId',
      'paymentVersion', 'targetType', 'targetId', 'amountMinor']) &&
    isPaymentScope(v) && isPaymentId(v.paymentId) &&
    isPaymentVersion(v.paymentVersion) && isTarget(v.targetType) &&
    isPaymentId(v.targetId) && isPaymentMinor(v.amountMinor)
export const isPaymentAllocationDraftRequest =
  (v: unknown): v is PaymentAllocationDraftRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId',
      'paymentVersion', 'targetType', 'targetId', 'amountMinor',
      'allocationKey', 'idempotencyKey']) && isPaymentScope(v) &&
    isPaymentId(v.paymentId) && isPaymentVersion(v.paymentVersion) &&
    isTarget(v.targetType) && isPaymentId(v.targetId) &&
    isPaymentMinor(v.amountMinor) && isPaymentCode(v.allocationKey) &&
    isPaymentKey(v.idempotencyKey)
