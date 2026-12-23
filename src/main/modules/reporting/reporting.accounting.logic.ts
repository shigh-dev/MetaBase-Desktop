// src/main/modules/reporting/reporting.accounting.logic.ts
import type { ReportingJournalSource, ReportingJournalStatus } from
  '../../../shared/contracts/reporting/report-accounting'

/** Finite enum cardinality bounds memory: seven statuses times the finite source list. */
export interface JournalStatusSourceCount {
  readonly status: ReportingJournalStatus
  readonly sourceType: ReportingJournalSource
  readonly count: number
}

export interface AccountingJournalCounts {
  readonly journalsTotal: number
  readonly postedCurrentStatusTotal: number
  readonly journalsByStatus: readonly { readonly status: ReportingJournalStatus; readonly count: number }[]
  readonly journalsBySource: readonly { readonly source: ReportingJournalSource; readonly count: number }[]
}

const statuses: readonly ReportingJournalStatus[] = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'REVERSED', 'REJECTED', 'CANCELLED'
]
const sources: readonly ReportingJournalSource[] = [
  'MANUAL', 'OPENING_BALANCE', 'PARTY_OPENING', 'SALES_INVOICE', 'SALES_RETURN', 'PURCHASE_INVOICE',
  'PURCHASE_RETURN', 'PAYMENT', 'REFUND', 'EXPENSE', 'STOCK_MOVEMENT',
  'STOCK_ADJUSTMENT', 'STOCK_COUNT', 'STOCK_TRANSFER', 'POS_SESSION_CLOSE',
  'CURRENCY_REVALUATION', 'PERIOD_CLOSING', 'OTHER'
]

/** Reduces grouped *counts* only, never reads individual journal entries or lines. */
export function summarizeAccountingJournalGroups(
  rows: readonly JournalStatusSourceCount[]
): AccountingJournalCounts {
  if (rows.length > statuses.length * sources.length)
    throw new Error('INVALID_ACCOUNTING_GROUPS')
  const countsByStatus = new Map<ReportingJournalStatus, number>()
  const countsBySource = new Map<ReportingJournalSource, number>()
  const seen = new Set<string>()
  let total = 0
  for (const row of rows) {
    if (!statuses.includes(row.status) || !sources.includes(row.sourceType) ||
        !Number.isSafeInteger(row.count) || row.count < 0)
      throw new Error('INVALID_ACCOUNTING_GROUPS')
    const key = `${row.status}:${row.sourceType}`
    if (seen.has(key)) throw new Error('DUPLICATE_ACCOUNTING_GROUP')
    seen.add(key)
    const nextTotal = total + row.count
    const nextStatus = (countsByStatus.get(row.status) ?? 0) + row.count
    const nextSource = (countsBySource.get(row.sourceType) ?? 0) + row.count
    if (![nextTotal, nextStatus, nextSource].every(Number.isSafeInteger))
      throw new Error('INVALID_ACCOUNTING_GROUPS')
    total = nextTotal
    countsByStatus.set(row.status, nextStatus)
    countsBySource.set(row.sourceType, nextSource)
  }
  return {
    journalsTotal: total,
    postedCurrentStatusTotal: countsByStatus.get('POSTED') ?? 0,
    journalsByStatus: statuses.filter(status => countsByStatus.has(status))
      .map(status => ({ status, count: countsByStatus.get(status)! })),
    journalsBySource: sources.filter(source => countsBySource.has(source))
      .map(source => ({ source, count: countsBySource.get(source)! }))
  }
}
