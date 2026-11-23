// src\shared\contracts\reporting\report-output-readiness.ts
import { reportingExactKeys, reportingId, reportingObject } from './reporting-common'
import type { ReportingBranchScope } from './reporting-common'

export const REPORTING_OUTPUT_METHODS = { INSPECT: 'reporting.output.inspect' } as const

export interface ReportingOutputInspectRequest extends ReportingBranchScope {
  readonly reportId: string
}

export type ReportingOutputWarning =
  | 'DRAFT_NOT_EXECUTABLE'
  | 'REPORT_EXPORT_DISABLED'
  | 'SNAPSHOT_NOT_VERIFIED'
  | 'EXISTING_SNAPSHOT_REQUIRES_REVIEW'
  | 'EXISTING_EXPORT_REQUIRES_REVIEW'
  | 'EXISTING_SCHEDULE_REQUIRES_REVIEW'
  | 'AUDIT_CHAIN_NOT_VERIFIED'

export interface ReportingOutputInspectResult {
  readonly legalEntityId: string
  readonly branchId: string
  readonly reportId: string
  readonly dataSource: 'SALES' | 'PURCHASES' | 'INVENTORY' | 'POS' | 'PAYMENTS' | 'GENERAL_LEDGER'
  readonly reportStatus: 'DRAFT'
  readonly reportVisibility: 'PRIVATE'
  readonly snapshotRecords: number
  readonly exportRecords: number
  readonly scheduleRecords: number
  readonly lastSnapshotStatus: string | null
  readonly lastSnapshotConsistency: string | null
  readonly lastSnapshotGeneratedAt: string | null
  readonly warnings: readonly ReportingOutputWarning[]
  readonly canExecuteNow: false
  readonly canExportNow: false
  readonly downloadAuthorized: false
  readonly snapshotVerified: false
  readonly financialTotalsVerified: false
  readonly auditChainVerified: false
}

export function isReportingOutputInspectRequest(value: unknown): value is ReportingOutputInspectRequest {
  return reportingObject(value) && reportingExactKeys(value,
    ['legalEntityId', 'branchId', 'reportId']) &&
    reportingId(value.legalEntityId) && reportingId(value.branchId) && reportingId(value.reportId)
}
