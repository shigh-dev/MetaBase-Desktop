// src\shared\contracts\reporting\report-inventory.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'
import type { ReportingWarningCode } from './reporting-common'

export const REPORTING_INVENTORY_METHODS = { SUMMARY: 'reporting.inventory.summary' } as const

export interface ReportingInventoryRequest extends ReportingPeriodRequest {}

export type ReportingInventoryMovementType =
  | 'OPENING' | 'PURCHASE_RECEIPT' | 'PURCHASE_RETURN_ISSUE' | 'SALES_ISSUE'
  | 'SALES_RETURN_RECEIPT' | 'TRANSFER_ISSUE' | 'TRANSFER_RECEIPT'
  | 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'COUNT_GAIN' | 'COUNT_LOSS'
  | 'MANUAL_RECEIPT' | 'MANUAL_ISSUE' | 'REVERSAL'

export type ReportingInventoryBalanceStatus = 'CURRENT' | 'STALE' | 'REBUILDING' | 'FAILED'

export interface ReportingInventorySummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly dateBasis: 'STOCK_MOVEMENT_POSTED_AT_UTC_INTERVAL'
  readonly balanceDateBasis: 'CURRENT_PROJECTION_NOT_PERIOD_FILTERED'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly movementsTotal: number
  readonly movementsByType: readonly { readonly type: ReportingInventoryMovementType; readonly count: number }[]
  readonly unlinkedReversalMovements: number
  readonly balanceRowsTotal: number
  readonly balanceRowsByStatus: readonly { readonly status: ReportingInventoryBalanceStatus; readonly count: number }[]
  readonly balanceRowsRequiringReview: number
  readonly warnings: readonly ReportingWarningCode[]
  readonly stockQuantitiesAggregated: false
  readonly inventoryValuationVerified: false
  readonly auditChainVerified: false
  readonly financialPostingPerformed: false
}

export const isReportingInventoryRequest = isReportingPeriodRequest
