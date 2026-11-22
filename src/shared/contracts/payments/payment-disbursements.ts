// src\shared\contracts\payments\payment-disbursements.ts
import { PAYMENT_STATUSES, isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentId, isPaymentCode, isPaymentMinor, isPaymentKey, isPaymentCurrency
} from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest, PaymentPageResult,
  PaymentStatus } from './payment-common'
export const PAYMENT_DISBURSEMENT_METHODS = {
  LIST: 'payments.disbursements.list', GET: 'payments.disbursements.get',
  CREATE_DRAFT: 'payments.disbursements.create-draft'
} as const
export interface PaymentDisbursementListRequest extends PaymentPageRequest {
  readonly status?: PaymentStatus
}
export interface PaymentDisbursementIdRequest extends PaymentBranchScope {
  readonly paymentId: string
}
export interface PaymentDisbursementDraftRequest extends PaymentBranchScope {
  readonly invoiceId: string
  readonly partyAccountId: string
  readonly paymentMethodId: string
  readonly paymentCode: string
  readonly currencyCode: string
  readonly amountMinor: string
  readonly idempotencyKey: string
}
export interface PaymentDisbursementRecord extends PaymentBranchScope {
  readonly id: string
  readonly paymentCode: string
  readonly purchaseInvoiceId: string
  readonly supplierPartyId: string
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
export type PaymentDisbursementListResult = PaymentPageResult<PaymentDisbursementRecord>
export const isPaymentDisbursementListRequest =
  (v: unknown): v is PaymentDisbursementListRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'page', 'pageSize'],
      ['status']) && isPaymentPage(v) &&
    (v.status === undefined || PAYMENT_STATUSES.some(s => s === v.status))
export const isPaymentDisbursementIdRequest =
  (v: unknown): v is PaymentDisbursementIdRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'paymentId']) &&
    isPaymentScope(v) && isPaymentId(v.paymentId)
export const isPaymentDisbursementDraftRequest =
  (v: unknown): v is PaymentDisbursementDraftRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'invoiceId',
      'partyAccountId', 'paymentMethodId', 'paymentCode', 'currencyCode', 'amountMinor',
      'idempotencyKey']) && isPaymentScope(v) && isPaymentId(v.invoiceId) &&
    isPaymentId(v.partyAccountId) && isPaymentId(v.paymentMethodId) &&
    isPaymentCode(v.paymentCode) && isPaymentCurrency(v.currencyCode) &&
    isPaymentMinor(v.amountMinor) && isPaymentKey(v.idempotencyKey)
