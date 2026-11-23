// src\shared\contracts\reporting\report-accounting.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'

export const REPORTING_ACCOUNTING_METHODS = { SUMMARY: 'reporting.accounting.summary' } as const
export interface ReportingAccountingRequest extends ReportingPeriodRequest {}
export type ReportingJournalStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' |
  'POSTED' | 'REVERSED' | 'REJECTED' | 'CANCELLED'
export type ReportingJournalSource = 'MANUAL' | 'OPENING_BALANCE' | 'SALES_INVOICE' |
  'SALES_RETURN' | 'PURCHASE_INVOICE' | 'PURCHASE_RETURN' | 'PAYMENT' | 'REFUND' |
  'EXPENSE' | 'STOCK_MOVEMENT' | 'STOCK_ADJUSTMENT' | 'STOCK_COUNT' |
  'STOCK_TRANSFER' | 'POS_SESSION_CLOSE' | 'CURRENCY_REVALUATION' |
  'PERIOD_CLOSING' | 'OTHER'
export interface ReportingAccountingSummary {
  readonly legalEntityId: string
  readonly branchId: string
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly asOfUtc: string
  readonly dateBasis: 'ACCOUNTING_DATE_UTC_INTERVAL_CURRENT_STATUS'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly journalsTotal: number
  readonly journalsByStatus: readonly { readonly status: ReportingJournalStatus; readonly count: number }[]
  readonly journalsBySource: readonly { readonly source: ReportingJournalSource; readonly count: number }[]
  readonly postedMissingBasicEvidence: number
  readonly warnings: readonly ('POSTED_EVIDENCE_INCOMPLETE' | 'AUDIT_CHAIN_NOT_VERIFIED' |
    'LEDGER_BALANCES_NOT_VERIFIED' | 'POSTING_ENGINE_NOT_VERIFIED' |
    'CURRENT_STATUS_NOT_HISTORICAL')[]
  readonly ledgerBalancesVerified: false
  readonly monetaryTotalsVerified: false
  readonly auditChainVerified: false
  readonly postingEngineVerified: false
  readonly financialPostingPerformed: false
}
export const isReportingAccountingRequest = isReportingPeriodRequest
