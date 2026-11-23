// src\shared\contracts\reporting\reporting-common.ts
export interface ReportingBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface ReportingPeriodScope extends ReportingBranchScope {
  readonly fromInclusive: string
  readonly toExclusive: string
}

export const REPORTING_CALCULATION_BASIS = 'OPERATIONAL_CURRENT' as const
export const REPORTING_DATE_BASIS = 'INVOICE_DATE_UTC_INTERVAL' as const

export const REPORTING_WARNING_CODES = [
  'POSTED_EVIDENCE_INCOMPLETE',
  'AUDIT_CHAIN_NOT_VERIFIED',
  'CURRENT_STATUS_NOT_HISTORICAL',
  'MONETARY_TOTALS_NOT_VERIFIED'
] as const
export type ReportingWarningCode = typeof REPORTING_WARNING_CODES[number]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const MAX_SPAN_MS = 366 * 24 * 60 * 60 * 1000

export function reportingObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

export function reportingExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function reportingId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export function reportingUtc(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_UTC.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value
}

export function reportingPeriod(value: Record<string, unknown>): boolean {
  if (!reportingId(value.legalEntityId) || !reportingId(value.branchId) ||
      !reportingUtc(value.fromInclusive) || !reportingUtc(value.toExclusive)) return false
  const from = Date.parse(value.fromInclusive)
  const to = Date.parse(value.toExclusive)
  return to > from && to - from <= MAX_SPAN_MS
}
