// src\shared\contracts\reporting\saved-reports.ts
import { reportingExactKeys, reportingId, reportingObject, reportingPeriod } from './reporting-common'
import type { ReportingBranchScope } from './reporting-common'

export const REPORTING_SAVED_METHODS = {
  LIST_DRAFTS: 'reporting.saved.list-drafts',
  GET_DRAFT: 'reporting.saved.get-draft',
  CREATE_DRAFT: 'reporting.saved.create-draft'
} as const
export const REPORTING_DRAFT_SOURCES = [
  'SALES', 'PURCHASES', 'INVENTORY', 'POS', 'PAYMENTS', 'GENERAL_LEDGER'
] as const
export type ReportingDraftSource = typeof REPORTING_DRAFT_SOURCES[number]
export interface SavedReportDraftListRequest extends ReportingBranchScope {
  readonly dataSource: ReportingDraftSource
  readonly page: number
  readonly pageSize: number
}
export interface SavedReportDraftGetRequest extends ReportingBranchScope {
  readonly reportId: string
}
export interface SavedReportDraftCreateRequest extends ReportingBranchScope {
  readonly name: string
  readonly dataSource: ReportingDraftSource
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly idempotencyKey: string
}
export interface SavedReportDraftRecord {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly name: string
  readonly dataSource: ReportingDraftSource
  readonly fromInclusive: string
  readonly toExclusive: string
  readonly status: 'DRAFT'
  readonly visibility: 'PRIVATE'
  readonly calculationBasis: 'OPERATIONAL_CURRENT'
  readonly version: number
  readonly createdAt: string
  readonly executionEnabled: false
  readonly schedulingEnabled: false
  readonly exportEnabled: false
  readonly auditChainVerified: false
}
export interface SavedReportDraftListResult {
  readonly items: readonly SavedReportDraftRecord[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
export function isReportingDraftSource(value: unknown): value is ReportingDraftSource {
  return REPORTING_DRAFT_SOURCES.some(source => source === value)
}
export function isSavedReportDraftListRequest(value: unknown): value is SavedReportDraftListRequest {
  if (!reportingObject(value) || !reportingExactKeys(value,
      ['legalEntityId', 'branchId', 'dataSource', 'page', 'pageSize'])) return false
  return reportingId(value.legalEntityId) && reportingId(value.branchId) &&
    isReportingDraftSource(value.dataSource) && typeof value.page === 'number' &&
    Number.isSafeInteger(value.page) && value.page >= 1 && value.page <= 1000 &&
    typeof value.pageSize === 'number' && Number.isSafeInteger(value.pageSize) &&
    value.pageSize >= 1 && value.pageSize <= 50
}
export function isSavedReportDraftGetRequest(value: unknown): value is SavedReportDraftGetRequest {
  return reportingObject(value) && reportingExactKeys(value,
    ['legalEntityId', 'branchId', 'reportId']) &&
    reportingId(value.legalEntityId) && reportingId(value.branchId) &&
    reportingId(value.reportId)
}
export function isSavedReportDraftCreateRequest(value: unknown): value is SavedReportDraftCreateRequest {
  if (!reportingObject(value) || !reportingExactKeys(value,
      ['legalEntityId', 'branchId', 'name', 'dataSource',
       'fromInclusive', 'toExclusive', 'idempotencyKey'])) return false
  return reportingPeriod(value) && isReportingDraftSource(value.dataSource) &&
    reportingId(value.idempotencyKey) && typeof value.name === 'string' &&
    value.name.length >= 3 && value.name.length <= 120 &&
    value.name === value.name.trim() && !/[\x00-\x1f\x7f]/.test(value.name)
}
