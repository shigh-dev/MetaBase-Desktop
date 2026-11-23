// src\shared\contracts\reporting\report-pos.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'
import type { ReportingWarningCode } from './reporting-common'

export const REPORTING_POS_METHODS = { SUMMARY: 'reporting.pos.summary' } as const
export interface ReportingPosRequest extends ReportingPeriodRequest {}
export type ReportingPosSessionStatus = 'OPENING' | 'OPEN' | 'SUSPENDED' | 'CLOSING'
  | 'PENDING_APPROVAL' | 'CLOSED' | 'FORCE_CLOSED' | 'CANCELLED'
export type ReportingCashMovementStatus = 'DRAFT' | 'POSTED' | 'REVERSED' | 'CANCELLED'
export type ReportingCashMovementType = 'OPENING_FLOAT' | 'CASH_SALE' | 'CASH_REFUND'
  | 'CASH_IN' | 'CASH_OUT' | 'CASH_DROP' | 'CASH_TRANSFER_IN'
  | 'CASH_TRANSFER_OUT' | 'CASH_CORRECTION' | 'REVERSAL'
export type ReportingCashDirection = 'IN' | 'OUT'

export interface ReportingPosSummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly sessionDateBasis: 'BUSINESS_DATE_UTC_INTERVAL_CURRENT_STATUS'
  readonly cashDateBasis: 'CASH_MOVEMENT_OCCURRED_AT_UTC_INTERVAL_CURRENT_STATUS'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly sessionsTotal: number
  readonly sessionsByStatus: readonly { readonly status: ReportingPosSessionStatus; readonly count: number }[]
  readonly cashMovementsTotal: number
  readonly cashByStatus: readonly { readonly status: ReportingCashMovementStatus; readonly count: number }[]
  readonly postedCashByDirection: readonly { readonly direction: ReportingCashDirection; readonly count: number }[]
  readonly postedCashByType: readonly { readonly type: ReportingCashMovementType; readonly count: number }[]
  readonly postedCashMissingTimestamp: number
  readonly warnings: readonly ReportingWarningCode[]
  readonly cashBalanceVerified: false
  readonly cashAmountsAggregated: false
  readonly auditChainVerified: false
  readonly financialPostingPerformed: false
}

export const isReportingPosRequest = isReportingPeriodRequest
