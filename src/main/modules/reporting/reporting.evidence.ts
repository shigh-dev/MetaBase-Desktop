// src\main\modules\reporting\reporting.evidence.ts
import type { ReportingWarningCode } from '../../../shared/contracts/reporting/reporting-common'

export function reportingWarnings(missingEvidenceCount: number): readonly ReportingWarningCode[] {
  if (!Number.isSafeInteger(missingEvidenceCount) || missingEvidenceCount < 0) {
    throw new Error('INVALID_REPORTING_EVIDENCE_COUNT')
  }
  const warnings: ReportingWarningCode[] = [
    'AUDIT_CHAIN_NOT_VERIFIED', 'CURRENT_STATUS_NOT_HISTORICAL',
    'MONETARY_TOTALS_NOT_VERIFIED'
  ]
  if (missingEvidenceCount > 0) warnings.unshift('POSTED_EVIDENCE_INCOMPLETE')
  return warnings
}
