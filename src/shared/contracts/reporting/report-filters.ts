// src\shared\contracts\reporting\report-filters.ts
import { reportingExactKeys, reportingObject, reportingPeriod } from './reporting-common'
import type { ReportingPeriodScope } from './reporting-common'

export interface ReportingPeriodRequest extends ReportingPeriodScope {}

export function isReportingPeriodRequest(value: unknown): value is ReportingPeriodRequest {
  return reportingObject(value) && reportingExactKeys(value, [
    'legalEntityId', 'branchId', 'fromInclusive', 'toExclusive'
  ]) && reportingPeriod(value)
}
