// src/shared/contracts/party-credit-terms.ts

export const PARTY_CREDIT_TERM_METHODS = {
  LIST: 'parties.credit-terms.list',
  CREATE: 'parties.credit-terms.create',
  UPDATE: 'parties.credit-terms.update',
  STATUS: 'parties.credit-terms.status'
} as const

export const PARTY_CREDIT_TERM_STATUSES = [
  'DRAFT', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED', 'ARCHIVED'
] as const

export type PartyCreditTermStatus =
  (typeof PARTY_CREDIT_TERM_STATUSES)[number]

export const PARTY_CREDIT_DUE_RULES = [
  'INVOICE_DATE', 'END_OF_MONTH', 'FIXED_DAY_OF_MONTH'
] as const

export type PartyCreditDueRule =
  (typeof PARTY_CREDIT_DUE_RULES)[number]

export interface PartyCreditTermValues {
  readonly name: string | null
  readonly description: string | null
  readonly dueRule: PartyCreditDueRule
  readonly paymentDueDays: number
  readonly gracePeriodDays: number
  readonly fixedDueDayOfMonth: number | null
  readonly creditLimitMinor: string | null
  readonly maximumOverdueMinor: string | null
  readonly maximumOverdueDays: number | null
  readonly allowPartialPayment: boolean
  readonly allowEarlyPayment: boolean
  readonly allowOverLimitWithApproval: boolean
  readonly requireApprovalForNewCredit: boolean
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly internalNotes: string | null
}

export interface PartyCreditTermRecord extends PartyCreditTermValues {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly partyId: string
  readonly partyAccountId: string
  readonly currencyCode: string
  readonly accountType: 'RECEIVABLE' | 'PAYABLE'
  readonly termCode: string
  readonly status: PartyCreditTermStatus
  readonly approvedById: string | null
  readonly approvedAt: string | null
  readonly approvalReference: string | null
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly expiredAt: string | null
  readonly revokedAt: string | null
  readonly archivedAt: string | null
  readonly statusReasonCode: string | null
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyCreditTermListRequest {
  readonly partyId: string
  readonly partyAccountId: string
  readonly page: number
  readonly pageSize: number
  readonly status?: PartyCreditTermStatus | 'ALL'
}

export interface PartyCreditTermListResult {
  readonly items: readonly PartyCreditTermRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

export interface CreatePartyCreditTermRequest extends PartyCreditTermValues {
  readonly partyId: string
  readonly partyAccountId: string
  readonly termCode?: string
}

export interface UpdatePartyCreditTermRequest {
  readonly partyId: string
  readonly partyAccountId: string
  readonly termId: string
  readonly version: number
  readonly changes: Partial<PartyCreditTermValues>
}

export interface ChangePartyCreditTermStatusRequest {
  readonly partyId: string
  readonly partyAccountId: string
  readonly termId: string
  readonly version: number
  readonly status: PartyCreditTermStatus
  readonly reasonCode?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TERM_CODE = /^[A-Za-z][A-Za-z0-9_-]{1,39}$/
const REASON_CODE = /^[A-Z][A-Z0-9_]{0,39}$/
const MONEY_MINOR = /^(0|[1-9][0-9]{0,18})$/
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

const MULTILINE_CONTROL =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const VALUE_KEYS = [
  'name', 'description', 'dueRule', 'paymentDueDays', 'gracePeriodDays',
  'fixedDueDayOfMonth', 'creditLimitMinor', 'maximumOverdueMinor',
  'maximumOverdueDays', 'allowPartialPayment', 'allowEarlyPayment',
  'allowOverLimitWithApproval', 'requireApprovalForNewCredit',
  'effectiveFrom', 'effectiveUntil', 'internalNotes'
] as const

function record(value: unknown): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) return false

  const proto: unknown = Object.getPrototypeOf(value)

  return proto === Object.prototype || proto === null
}

function only(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).every((key) => fields.includes(key))
}

function exact(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function int(
  value: unknown,
  min: number,
  max: number
): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
}

function enumValue<const T extends string>(
  value: unknown,
  values: readonly T[]
): value is T {
  return typeof value === 'string' &&
    values.some((item) => item === value)
}

function textOrNull(
  value: unknown,
  max: number,
  multiline = false
): boolean {
  return value === null ||
    (
      typeof value === 'string' &&
      value.length <= max &&
      !(multiline ? MULTILINE_CONTROL : CONTROL).test(value)
    )
}

function moneyOrNull(value: unknown): boolean {
  return value === null ||
    (
      typeof value === 'string' &&
      MONEY_MINOR.test(value) &&
      BigInt(value) <= 9223372036854775807n
    )
}

function iso(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  ) return false

  const date = new Date(value)

  return Number.isFinite(date.getTime()) &&
    date.toISOString() === value
}

function fieldValid(key: string, value: unknown): boolean {
  switch (key) {
    case 'name':
      return textOrNull(value, 160)

    case 'description':
      return textOrNull(value, 1000, true)

    case 'internalNotes':
      return textOrNull(value, 2000, true)

    case 'dueRule':
      return enumValue(value, PARTY_CREDIT_DUE_RULES)

    case 'paymentDueDays':
    case 'gracePeriodDays':
      return int(value, 0, 3650)

    case 'fixedDueDayOfMonth':
      return value === null || int(value, 1, 31)

    case 'creditLimitMinor':
    case 'maximumOverdueMinor':
      return moneyOrNull(value)

    case 'maximumOverdueDays':
      return value === null || int(value, 0, 36500)

    case 'allowPartialPayment':
    case 'allowEarlyPayment':
    case 'allowOverLimitWithApproval':
    case 'requireApprovalForNewCredit':
      return typeof value === 'boolean'

    case 'effectiveFrom':
      return iso(value)

    case 'effectiveUntil':
      return value === null || iso(value)

    default:
      return false
  }
}

function validValues(
  value: Record<string, unknown>,
  all: boolean
): boolean {
  if (!only(value, VALUE_KEYS)) return false

  if (all && !exact(value, VALUE_KEYS)) return false

  if (
    !Object.entries(value).every(
      ([key, part]) => fieldValid(key, part)
    )
  ) return false

  const rule = value.dueRule

  if (
    all &&
    (
      (rule === 'FIXED_DAY_OF_MONTH') !==
      (value.fixedDueDayOfMonth !== null)
    )
  ) return false

  if (
    all &&
    value.effectiveUntil !== null &&
    typeof value.effectiveFrom === 'string' &&
    typeof value.effectiveUntil === 'string' &&
    value.effectiveUntil <= value.effectiveFrom
  ) return false

  return true
}

export function isPartyCreditTermListRequest(
  value: unknown
): value is PartyCreditTermListRequest {
  return record(value) &&
    only(value, [
      'partyId', 'partyAccountId', 'page', 'pageSize', 'status'
    ]) &&
    id(value.partyId) &&
    id(value.partyAccountId) &&
    int(value.page, 1, 100000) &&
    int(value.pageSize, 1, 50) &&
    (
      !Object.hasOwn(value, 'status') ||
      value.status === 'ALL' ||
      enumValue(value.status, PARTY_CREDIT_TERM_STATUSES)
    )
}

export function isCreatePartyCreditTermRequest(
  value: unknown
): value is CreatePartyCreditTermRequest {
  if (
    !record(value) ||
    !id(value.partyId) ||
    !id(value.partyAccountId) ||
    (
      Object.hasOwn(value, 'termCode') &&
      (
        typeof value.termCode !== 'string' ||
        !TERM_CODE.test(value.termCode)
      )
    )
  ) return false

  const values = Object.fromEntries(
    Object.entries(value).filter(([key]) =>
      !['partyId', 'partyAccountId', 'termCode'].includes(key)
    )
  )

  return validValues(values, true)
}

export function isUpdatePartyCreditTermRequest(
  value: unknown
): value is UpdatePartyCreditTermRequest {
  return record(value) &&
    exact(value, [
      'partyId', 'partyAccountId', 'termId', 'version', 'changes'
    ]) &&
    id(value.partyId) &&
    id(value.partyAccountId) &&
    id(value.termId) &&
    int(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    record(value.changes) &&
    Object.keys(value.changes).length > 0 &&
    validValues(value.changes, false)
}

export function isChangePartyCreditTermStatusRequest(
  value: unknown
): value is ChangePartyCreditTermStatusRequest {
  return record(value) &&
    only(value, [
      'partyId', 'partyAccountId', 'termId',
      'version', 'status', 'reasonCode'
    ]) &&
    id(value.partyId) &&
    id(value.partyAccountId) &&
    id(value.termId) &&
    int(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    enumValue(value.status, PARTY_CREDIT_TERM_STATUSES) &&
    (
      !Object.hasOwn(value, 'reasonCode') ||
      value.reasonCode === null ||
      (
        typeof value.reasonCode === 'string' &&
        REASON_CODE.test(value.reasonCode)
      )
    )
}