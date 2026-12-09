// src\shared\contracts\payments\cash-reconciliation.ts
import { isPaymentObject, paymentKeys, isPaymentScope,
  isPaymentCurrency } from './payment-common'
import type { PaymentBranchScope } from './payment-common'
export const PAYMENT_CASH_METHODS = {
  NON_POS_EXPOSURE: 'payments.cash.non-pos-exposure'
} as const
export interface PaymentCashExposureRequest extends PaymentBranchScope {
  readonly currencyCode: string
}
export interface PaymentCashExposure {
  readonly currencyCode: string
  readonly nonPosDraftCount: number
  readonly nonPosPostedRecordCount: number
  readonly nonPosPostedReceiptRecordsMinor: string
  readonly nonPosPostedDisbursementRecordsMinor: string
  readonly physicalCashBalanceKnown: false
  readonly journalPostingVerified: false
  readonly financialPostingPerformed: false
  readonly blockers: readonly string[]
}
export const isPaymentCashExposureRequest =
  (v: unknown): v is PaymentCashExposureRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId',
      'currencyCode']) && isPaymentScope(v) && isPaymentCurrency(v.currencyCode)
