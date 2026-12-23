// src\shared\contracts\payments\payment-reconciliation.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentId,
  isPaymentCurrency } from './payment-common'
import type { PaymentBranchScope } from './payment-common'
export const PAYMENT_RECONCILIATION_METHODS = {
  SUMMARY: 'payments.reconciliation.summary',
  PAYMENT: 'payments.reconciliation.payment'
} as const
export const PAYMENT_INTEGRITY_METHODS = {
  INSPECT: 'payments.integrity.inspect'
} as const
export interface PaymentCurrencySummaryRequest extends PaymentBranchScope {
  readonly currencyCode: string
}
export interface PaymentReconciliationPaymentRequest extends PaymentBranchScope {
  readonly paymentId: string
}
export interface PaymentCurrencySummary {
  readonly currencyCode: string
  readonly totalPaymentRecords: number
  readonly draftRecords: number
  readonly postedRecords: number
  readonly otherStatusRecords: number
  readonly postedReceiptsMinor: string
  readonly postedDisbursementsMinor: string
  readonly postedRefundRecords: number
  readonly postedRefundsMinor: string
  readonly sumsAreLedgerBalances: false
  readonly settlementVerified: false
  readonly accountingVerified: false
  readonly blockers: readonly string[]
}
export interface PaymentIntegrityResult {
  readonly paymentId: string
  readonly status: string
  readonly version: number
  readonly currencyCode: string
  readonly direction: string
  readonly amountMinor: string
  readonly allocatedAmountMinor: string
  readonly unallocatedAmountMinor: string
  readonly postedAllocationNetMinor: string
  readonly postedRefundMinor: string
  readonly pendingRefundMinor: string
  readonly auditEvidencePresent: boolean
  readonly journalEntryCount: number
  readonly postedAt: string | null
  readonly integrityVerified: boolean
  readonly accountingPostingVerified: boolean
  readonly settlementVerified: boolean
  readonly financialPostingPerformed: false
  readonly blockers: readonly string[]
}
export const isPaymentCurrencySummaryRequest = (v: unknown): v is PaymentCurrencySummaryRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId',
    'currencyCode']) && isPaymentScope(v) && isPaymentCurrency(v.currencyCode)
export const isPaymentReconciliationPaymentRequest =
  (v: unknown): v is PaymentReconciliationPaymentRequest =>
    isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId',
      'paymentId']) && isPaymentScope(v) && isPaymentId(v.paymentId)
