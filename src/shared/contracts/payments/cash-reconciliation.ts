// src\shared\contracts\payments\cash-reconciliation.ts
import { isPaymentObject, paymentKeys, isPaymentScope,
  isPaymentId, isPaymentCurrency } from './payment-common'
import type { PaymentBranchScope } from './payment-common'
export const PAYMENT_CASH_METHODS = {
  SESSION_PREVIEW: 'payments.cash.session-preview',
  NON_POS_EXPOSURE: 'payments.cash.non-pos-exposure'
} as const
export interface PaymentCashSessionRequest extends PaymentBranchScope {
  readonly posSessionId: string
}
export interface PaymentCashExposureRequest extends PaymentBranchScope {
  readonly currencyCode: string
}
export interface PaymentCashSessionPreview {
  readonly posSessionId: string
  readonly sessionStatus: string
  readonly currencyCode: string
  readonly sessionVersion: number
  readonly expectedDrawerMinor: string
  readonly openingFloatMinor: string
  readonly manualMovementCount: string
  readonly lastMovementSequence: string
  readonly linkedPaymentCount: number
  readonly linkedSalesInvoiceCount: number
  readonly linkedRefundCount: number
  readonly canSettle: false
  readonly financialPostingPerformed: false
  readonly blockers: readonly string[]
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
export const isPaymentCashSessionRequest =
  (v: unknown): v is PaymentCashSessionRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId',
      'posSessionId']) && isPaymentScope(v) && isPaymentId(v.posSessionId)
export const isPaymentCashExposureRequest =
  (v: unknown): v is PaymentCashExposureRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId',
      'currencyCode']) && isPaymentScope(v) && isPaymentCurrency(v.currencyCode)
