// src\shared\contracts\reporting\report-sales.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'
import type { ReportingWarningCode } from './reporting-common'

export const REPORTING_SALES_METHODS = { SUMMARY: 'reporting.sales.summary' } as const

export interface ReportingSalesRequest extends ReportingPeriodRequest {}

export interface ReportingSalesSummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly dateBasis: 'INVOICE_DATE_UTC_INTERVAL'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly invoicesTotal: number
  readonly invoicesDraft: number
  readonly invoicesPendingApproval: number
  readonly invoicesApproved: number
  readonly invoicesPosted: number
  readonly invoicesVoided: number
  readonly invoicesCancelled: number
  readonly postedMissingBasicEvidence: number
  readonly warnings: readonly ReportingWarningCode[]
  readonly financialPostingPerformed: false
  readonly monetaryTotalsVerified: false
  readonly auditChainVerified: false
}

export const isReportingSalesRequest = isReportingPeriodRequest
