// src\shared\contracts\reporting\report-integrity.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'

export const REPORTING_INTEGRITY_METHODS = { SUMMARY: 'reporting.integrity.summary' } as const
export interface ReportingIntegrityRequest extends ReportingPeriodRequest {}
export type ReportingIntegrityWarning = 'MIXED_DATE_BASIS_NOT_COMPARABLE' |
  'CROSS_MODULE_RECONCILIATION_NOT_VERIFIED' | 'AUDIT_CHAIN_NOT_VERIFIED' |
  'SOURCE_POSTED_EVIDENCE_INCOMPLETE' | 'JOURNAL_SOURCE_REFERENCE_MISSING'
export interface ReportingIntegritySourceCounts {
  readonly postedSourceDocuments: number
  readonly postedJournalEntriesBySource: number
  readonly sourcePostedMissingEvidence: number
  readonly postedJournalsMissingSourceRelation: number
}
export interface ReportingIntegritySummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly sourceDateBases: readonly ['SALES_INVOICE_DATE', 'PURCHASE_INVOICE_DATE', 'PAYMENT_DATE']
  readonly journalDateBasis: 'ACCOUNTING_DATE'
  readonly sales: ReportingIntegritySourceCounts
  readonly purchases: ReportingIntegritySourceCounts
  readonly payments: ReportingIntegritySourceCounts
  readonly warnings: readonly ReportingIntegrityWarning[]
  readonly crossModuleAmountsReconciled: false
  readonly sourceToJournalCompletenessVerified: false
  readonly auditChainVerified: false
  readonly financialPostingPerformed: false
}
export const isReportingIntegrityRequest = isReportingPeriodRequest
