export const PARTY_ACCOUNT_METHODS = {
  LIST: 'parties.accounts.list',
  CREATE: 'parties.accounts.create',
  UPDATE: 'parties.accounts.update',
  STATUS: 'parties.accounts.status'
} as const

export const PARTY_ACCOUNT_TYPES = ['RECEIVABLE', 'PAYABLE'] as const
export type PartyAccountType = (typeof PARTY_ACCOUNT_TYPES)[number]

export const PARTY_ACCOUNT_STATUSES = [
  'ACTIVE', 'ON_HOLD', 'SUSPENDED', 'CLOSED', 'ARCHIVED'
] as const
export type PartyAccountStatus = (typeof PARTY_ACCOUNT_STATUSES)[number]

export const PARTY_ACCOUNT_MUTABLE_STATUSES = [
  'ACTIVE', 'ON_HOLD', 'SUSPENDED'
] as const
export type PartyAccountMutableStatus = (typeof PARTY_ACCOUNT_MUTABLE_STATUSES)[number]

export interface PartyAccountValues {
  readonly name?: string | null
  readonly description?: string | null
  readonly internalNotes?: string | null
  readonly allowPartialSettlement?: boolean
  readonly allowOverpayment?: boolean
  readonly requireCreditApproval?: boolean
}

export interface PartyAccountRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly partyId: string
  readonly currencyCode: string
  readonly ledgerAccountId: string | null
  readonly accountCode: string
  readonly accountType: PartyAccountType
  readonly status: PartyAccountStatus
  readonly name: string | null
  readonly description: string | null
  readonly internalNotes: string | null
  readonly allowPartialSettlement: boolean
  readonly allowOverpayment: boolean
  readonly requireCreditApproval: boolean
  readonly isSystemProtected: boolean
  readonly openingBalanceMinor: string
  readonly openingBalanceDate: string | null
  readonly openingBalanceReference: string | null
  readonly lastActivityAt: string | null
  readonly lastReconciledAt: string | null
  readonly statusReasonCode: string | null
  readonly holdReasonCode: string | null
  readonly version: number
  readonly openedAt: string
  readonly closedAt: string | null
  readonly suspendedAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyAccountListRequest {
  readonly partyId: string
  readonly page: number
  readonly pageSize: number
  readonly accountType?: PartyAccountType | 'ALL'
  readonly status?: PartyAccountStatus | 'ALL'
  readonly legalEntityId?: string
}

export interface PartyAccountListResult {
  readonly items: readonly PartyAccountRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

export interface CreatePartyAccountRequest extends PartyAccountValues {
  readonly partyId: string
  readonly legalEntityId: string
  readonly currencyCode: string
  readonly accountCode: string
  readonly accountType: PartyAccountType
}

export interface UpdatePartyAccountRequest {
  readonly partyId: string
  readonly partyAccountId: string
  readonly version: number
  readonly changes: PartyAccountValues
}

export interface ChangePartyAccountStatusRequest {
  readonly partyId: string
  readonly partyAccountId: string
  readonly version: number
  readonly status: PartyAccountMutableStatus
  readonly reasonCode?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ACCOUNT_CODE = /^[A-Za-z][A-Za-z0-9_-]{1,39}$/
const CURRENCY_CODE = /^[A-Z]{3}$/
const REASON_CODE = /^[A-Z][A-Z0-9_]{0,39}$/
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
const VALUE_FIELDS = [
  'name', 'description', 'internalNotes',
  'allowPartialSettlement', 'allowOverpayment', 'requireCreditApproval'
] as const

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function only(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).every((key) => fields.includes(key))
}

function exact(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key))
}

function oneOf<const T extends string>(value: unknown, choices: readonly T[]): value is T {
  return typeof value === 'string' && choices.some((choice) => choice === value)
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function nullableText(value: unknown, maxLength: number): boolean {
  return value === null || (
    typeof value === 'string' && value.length <= maxLength && !CONTROL.test(value)
  )
}

function valuesValid(value: Record<string, unknown>): boolean {
  if (!only(value, VALUE_FIELDS)) return false
  return Object.entries(value).every(([key, field]) => {
    if (key === 'name') return nullableText(field, 160)
    if (key === 'description') return nullableText(field, 1000)
    if (key === 'internalNotes') return nullableText(field, 2000)
    if (key === 'allowPartialSettlement' || key === 'allowOverpayment' || key === 'requireCreditApproval') {
      return typeof field === 'boolean'
    }
    return false
  })
}

export function isPartyAccountListRequest(value: unknown): value is PartyAccountListRequest {
  return record(value) && only(value, [
    'partyId', 'page', 'pageSize', 'accountType', 'status', 'legalEntityId'
  ]) && id(value.partyId) && integer(value.page, 1, 100000) && integer(value.pageSize, 1, 50) &&
    (!Object.hasOwn(value, 'accountType') || value.accountType === 'ALL' || oneOf(value.accountType, PARTY_ACCOUNT_TYPES)) &&
    (!Object.hasOwn(value, 'status') || value.status === 'ALL' || oneOf(value.status, PARTY_ACCOUNT_STATUSES)) &&
    (!Object.hasOwn(value, 'legalEntityId') || id(value.legalEntityId))
}

export function isCreatePartyAccountRequest(value: unknown): value is CreatePartyAccountRequest {
  if (!record(value) || !id(value.partyId) || !id(value.legalEntityId) ||
    !oneOf(value.accountType, PARTY_ACCOUNT_TYPES) ||
    typeof value.currencyCode !== 'string' || !CURRENCY_CODE.test(value.currencyCode) ||
    typeof value.accountCode !== 'string' || !ACCOUNT_CODE.test(value.accountCode)) return false
  const values = Object.fromEntries(Object.entries(value).filter(([key]) =>
    !['partyId', 'legalEntityId', 'currencyCode', 'accountCode', 'accountType'].includes(key)
  ))
  return valuesValid(values)
}

export function isUpdatePartyAccountRequest(value: unknown): value is UpdatePartyAccountRequest {
  return record(value) && exact(value, ['partyId', 'partyAccountId', 'version', 'changes']) &&
    id(value.partyId) && id(value.partyAccountId) && integer(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    record(value.changes) && Object.keys(value.changes).length > 0 && valuesValid(value.changes)
}

export function isChangePartyAccountStatusRequest(value: unknown): value is ChangePartyAccountStatusRequest {
  return record(value) && only(value, [
    'partyId', 'partyAccountId', 'version', 'status', 'reasonCode'
  ]) && id(value.partyId) && id(value.partyAccountId) && integer(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    oneOf(value.status, PARTY_ACCOUNT_MUTABLE_STATUSES) &&
    (!Object.hasOwn(value, 'reasonCode') || value.reasonCode === null ||
      (typeof value.reasonCode === 'string' && REASON_CODE.test(value.reasonCode)))
}
