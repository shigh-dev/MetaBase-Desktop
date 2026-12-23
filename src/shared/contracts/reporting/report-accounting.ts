// src/shared/contracts/reporting/report-accounting.ts
import { isReportingPeriodRequest } from './report-filters'
import type { ReportingPeriodRequest } from './report-filters'
import { reportingObject, reportingUtc } from './reporting-common'

export const REPORTING_ACCOUNTING_METHODS = { SUMMARY: 'reporting.accounting.summary' } as const
export interface ReportingAccountingRequest extends ReportingPeriodRequest {}
export type ReportingJournalStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' |
  'POSTED' | 'REVERSED' | 'REJECTED' | 'CANCELLED'
export type ReportingJournalSource = 'MANUAL' | 'OPENING_BALANCE' | 'PARTY_OPENING' | 'SALES_INVOICE' |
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
  /** This *read-only report* did not perform any posting; not a global no-posting claim. */
  readonly financialPostingPerformed: false
}
export const isReportingAccountingRequest = isReportingPeriodRequest

const knownStatuses: readonly ReportingJournalStatus[] = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'REVERSED', 'REJECTED', 'CANCELLED'
]
const knownSources: readonly ReportingJournalSource[] = [
  'MANUAL', 'OPENING_BALANCE', 'PARTY_OPENING', 'SALES_INVOICE', 'SALES_RETURN', 'PURCHASE_INVOICE',
  'PURCHASE_RETURN', 'PAYMENT', 'REFUND', 'EXPENSE', 'STOCK_MOVEMENT',
  'STOCK_ADJUSTMENT', 'STOCK_COUNT', 'STOCK_TRANSFER', 'POS_SESSION_CLOSE',
  'CURRENCY_REVALUATION', 'PERIOD_CLOSING', 'OTHER'
]
const knownWarnings: readonly ReportingAccountingSummary['warnings'][number][] = [
  'POSTED_EVIDENCE_INCOMPLETE', 'AUDIT_CHAIN_NOT_VERIFIED',
  'LEDGER_BALANCES_NOT_VERIFIED', 'POSTING_ENGINE_NOT_VERIFIED',
  'CURRENT_STATUS_NOT_HISTORICAL'
]
function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** Renderer defense against stale/mis-scoped or malformed RPC responses. */
export function isReportingAccountingSummaryForRequest(
  value: unknown, request: ReportingAccountingRequest
): value is ReportingAccountingSummary {
  if (!reportingObject(value) ||
      value.legalEntityId !== request.legalEntityId || value.branchId !== request.branchId ||
      value.fromInclusive !== request.fromInclusive || value.toExclusive !== request.toExclusive ||
      !reportingUtc(value.asOfUtc) ||
      value.dateBasis !== 'ACCOUNTING_DATE_UTC_INTERVAL_CURRENT_STATUS' ||
      value.calculationBasis !== 'OPERATIONAL_CURRENT' ||
      !validCount(value.journalsTotal) || !validCount(value.postedMissingBasicEvidence) ||
      value.ledgerBalancesVerified !== false || value.monetaryTotalsVerified !== false ||
      value.auditChainVerified !== false || value.postingEngineVerified !== false ||
      value.financialPostingPerformed !== false ||
      !Array.isArray(value.journalsByStatus) || !Array.isArray(value.journalsBySource) ||
      !Array.isArray(value.warnings) ||
      value.journalsByStatus.length > knownStatuses.length ||
      value.journalsBySource.length > knownSources.length ||
      value.warnings.length > knownWarnings.length) return false
  let statusTotal = 0
  let sourceTotal = 0
  let postedStatusCount = 0
  const statusSeen = new Set<string>()
  const sourceSeen = new Set<string>()
  for (const row of value.journalsByStatus) {
    if (!reportingObject(row) || !knownStatuses.includes(row.status as ReportingJournalStatus) ||
        !validCount(row.count) || statusSeen.has(row.status as string)) return false
    statusSeen.add(row.status as string)
    statusTotal += row.count
    if (!Number.isSafeInteger(statusTotal)) return false
    if (row.status === 'POSTED') postedStatusCount = row.count
  }
  for (const row of value.journalsBySource) {
    if (!reportingObject(row) || !knownSources.includes(row.source as ReportingJournalSource) ||
        !validCount(row.count) || sourceSeen.has(row.source as string)) return false
    sourceSeen.add(row.source as string)
    sourceTotal += row.count
    if (!Number.isSafeInteger(sourceTotal)) return false
  }
  if (statusTotal !== value.journalsTotal || sourceTotal !== value.journalsTotal ||
      value.postedMissingBasicEvidence > postedStatusCount) return false
  const warningsSeen = new Set<string>()
  for (const warning of value.warnings) {
    if (typeof warning !== 'string' || !knownWarnings.includes(warning as typeof knownWarnings[number]) ||
        warningsSeen.has(warning)) return false
    warningsSeen.add(warning)
  }
  return value.postedMissingBasicEvidence === 0 || warningsSeen.has('POSTED_EVIDENCE_INCOMPLETE')
}
