// src\shared\contracts\reporting\report-payments.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'
import type { ReportingWarningCode } from './reporting-common'

export const REPORTING_PAYMENTS_METHODS = { SUMMARY: 'reporting.payments.summary' } as const
export interface ReportingPaymentsRequest extends ReportingPeriodRequest {}
export type ReportingPaymentStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED'
  | 'PENDING_CLEARANCE' | 'POSTED' | 'FAILED' | 'REVERSED' | 'VOIDED' | 'CANCELLED'
export type ReportingPaymentDirection = 'RECEIPT' | 'DISBURSEMENT'
export type ReportingSettlementStatus = 'NOT_REQUIRED' | 'PENDING'
  | 'PARTIALLY_CLEARED' | 'CLEARED' | 'FAILED' | 'DISPUTED'

export interface ReportingPaymentsSummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly dateBasis: 'PAYMENT_DATE_UTC_INTERVAL_CURRENT_STATUS'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly paymentsTotal: number
  readonly paymentsByStatus: readonly { readonly status: ReportingPaymentStatus; readonly count: number }[]
  readonly paymentsByDirection: readonly { readonly direction: ReportingPaymentDirection; readonly count: number }[]
  readonly paymentsBySettlement: readonly { readonly status: ReportingSettlementStatus; readonly count: number }[]
  readonly postedMissingBasicEvidence: number
  readonly cashMethodPaymentsTotal: number
  readonly cashMethodPaymentsPosted: number
  /** Verified scoped party payments only; null means unavailable or not authorized. */
  readonly partySettlementTotals: readonly {currencyCode:string;minorUnits:number;purpose:'SETTLE'|'LOAN'|'ADVANCE'|'REFUND'|'REVERSAL';direction:ReportingPaymentDirection;count:number;amountMinor:string}[] | null
  readonly warnings: readonly ReportingWarningCode[]
  readonly cashDrawerBalanceVerified: false
  readonly bankBalanceVerified: false
  readonly settlementVerified: false
  readonly monetaryTotalsVerified: false
  readonly auditChainVerified: false
  readonly financialPostingPerformed: false
}

export const isReportingPaymentsRequest = isReportingPeriodRequest
