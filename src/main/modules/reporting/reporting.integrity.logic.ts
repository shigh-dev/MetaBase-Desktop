// src\main\modules\reporting\reporting.integrity.logic.ts
import type {
  ReportingIntegritySourceCounts,
  ReportingIntegrityWarning
} from '../../../shared/contracts/reporting/report-integrity'

export function verifyReportingIntegrityCounts(
  sources: readonly ReportingIntegritySourceCounts[]
): readonly ReportingIntegrityWarning[] {
  if (sources.length !== 3) {
    throw new Error('INVALID_INTEGRITY_SOURCES')
  }

  const warnings: ReportingIntegrityWarning[] = [
    'MIXED_DATE_BASIS_NOT_COMPARABLE',
    'CROSS_MODULE_RECONCILIATION_NOT_VERIFIED',
    'AUDIT_CHAIN_NOT_VERIFIED'
  ]

  for (const source of sources) {
    const counts = [
      source.postedSourceDocuments,
      source.postedJournalEntriesBySource,
      source.sourcePostedMissingEvidence,
      source.postedJournalsMissingSourceRelation
    ]

    if (
      counts.some((count) => !Number.isSafeInteger(count) || count < 0) ||
      source.sourcePostedMissingEvidence > source.postedSourceDocuments ||
      source.postedJournalsMissingSourceRelation > source.postedJournalEntriesBySource
    ) {
      throw new Error('INVALID_INTEGRITY_COUNTS')
    }

    if (
      source.sourcePostedMissingEvidence > 0 &&
      !warnings.includes('SOURCE_POSTED_EVIDENCE_INCOMPLETE')
    ) {
      warnings.push('SOURCE_POSTED_EVIDENCE_INCOMPLETE')
    }

    if (
      source.postedJournalsMissingSourceRelation > 0 &&
      !warnings.includes('JOURNAL_SOURCE_REFERENCE_MISSING')
    ) {
      warnings.push('JOURNAL_SOURCE_REFERENCE_MISSING')
    }
  }

  return warnings
}
