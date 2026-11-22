// src\shared\contracts\payments\payment-receipts.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentId, isPaymentCode, isPaymentMinor, isPaymentKey,
  PAYMENT_STATUSES } from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest, PaymentPageResult,
  PaymentStatus } from './payment-common'
export const PAYMENT_RECEIPT_METHODS = {
  LIST: 'payments.receipts.list', GET: 'payments.receipts.get',
  CREATE_DRAFT: 'payments.receipts.create-draft'
} as const
export interface PaymentReceiptListRequest extends PaymentPageRequest {
  readonly status?: PaymentStatus
}
export interface PaymentReceiptIdRequest extends PaymentBranchScope {
  readonly paymentId: string
}
export interface PaymentReceiptDraftRequest extends PaymentBranchScope {
  readonly invoiceId: string
  readonly partyAccountId: string
  readonly paymentMethodId: string
  readonly paymentCode: string
  readonly amountMinor: string
  readonly idempotencyKey: string
}
export interface PaymentReceiptRecord extends PaymentBranchScope {
  readonly id: string
  readonly paymentCode: string
  readonly salesInvoiceId: string
  readonly partyId: string
  readonly partyAccountId: string
  readonly paymentMethodId: string
  readonly currencyCode: string
  readonly amountMinor: string
  readonly allocatedAmountMinor: string
  readonly unallocatedAmountMinor: string
  readonly status: PaymentStatus
  readonly version: number
  readonly paymentDate: string
  readonly createdAt: string
  readonly postedAt: string | null
  readonly paymentPosted: boolean
}
export type PaymentReceiptListResult = PaymentPageResult<PaymentReceiptRecord>
export const isPaymentReceiptListRequest = (v: unknown): v is PaymentReceiptListRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'page', 'pageSize'], ['status']) &&
  isPaymentPage(v) && (v.status === undefined || PAYMENT_STATUSES.some(s => s === v.status))
export const isPaymentReceiptIdRequest = (v: unknown): v is PaymentReceiptIdRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId']) &&
  isPaymentScope(v) && isPaymentId(v.paymentId)
export const isPaymentReceiptDraftRequest = (v: unknown): v is PaymentReceiptDraftRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'invoiceId',
    'partyAccountId', 'paymentMethodId', 'paymentCode', 'amountMinor', 'idempotencyKey']) &&
  isPaymentScope(v) && isPaymentId(v.invoiceId) && isPaymentId(v.partyAccountId) &&
  isPaymentId(v.paymentMethodId) && isPaymentCode(v.paymentCode) &&
  isPaymentMinor(v.amountMinor) && isPaymentKey(v.idempotencyKey)
