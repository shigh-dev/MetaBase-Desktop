// src/shared/contracts/party-accounts.ts

export const PARTY_ACCOUNT_METHODS = {
  LIST: 'parties.accounts.list',
  OPTIONS: 'parties.accounts.options',
  CREATE: 'parties.accounts.create',
  UPDATE: 'parties.accounts.update',
  STATUS: 'parties.accounts.status'
} as const

export const PARTY_ACCOUNT_TYPES = [
  'RECEIVABLE', 'PAYABLE'
] as const

export type PartyAccountType =
  (typeof PARTY_ACCOUNT_TYPES)[number]

export const PARTY_ACCOUNT_STATUSES = [
  'ACTIVE', 'ON_HOLD', 'SUSPENDED', 'CLOSED', 'ARCHIVED'
] as const

export type PartyAccountStatus =
  (typeof PARTY_ACCOUNT_STATUSES)[number]

export const PARTY_ACCOUNT_MUTABLE_STATUSES = [
  'ACTIVE', 'ON_HOLD', 'SUSPENDED'
] as const

export type PartyAccountMutableStatus =
  (typeof PARTY_ACCOUNT_MUTABLE_STATUSES)[number]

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
  readonly legalEntityName?: string
  readonly currencyMinorUnits?: number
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
  /** Legacy field; do not add to the canonical journal balance. */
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
  readonly accountCode?: string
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

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const ACCOUNT_CODE = /^[A-Za-z][A-Za-z0-9_-]{1,39}$/
const CURRENCY_CODE = /^[A-Z]{3}$/
const REASON_CODE = /^[A-Z][A-Z0-9_]{0,39}$/

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

const MULTILINE_CONTROL =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const VALUE_FIELDS = [
  'name',
  'description',
  'internalNotes',
  'allowPartialSettlement',
  'allowOverpayment',
  'requireCreditApproval'
] as const

function record(
  value: unknown
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) return false

  const prototype: unknown = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

function only(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).every(
    (key) => fields.includes(key)
  )
}

function exact(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
}

function oneOf<const T extends string>(
  value: unknown,
  choices: readonly T[]
): value is T {
  return typeof value === 'string' &&
    choices.some((choice) => choice === value)
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function integer(
  value: unknown,
  min: number,
  max: number
): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
}

function nullableText(
  value: unknown,
  maxLength: number,
  multiline = false
): boolean {
  return value === null || (
    typeof value === 'string' &&
    value.length <= maxLength &&
    !(multiline ? MULTILINE_CONTROL : CONTROL).test(value)
  )
}

function valuesValid(
  value: Record<string, unknown>
): boolean {
  if (!only(value, VALUE_FIELDS)) return false

  return Object.entries(value).every(([key, field]) => {
    if (key === 'name') {
      return nullableText(field, 160)
    }

    if (key === 'description') {
      return nullableText(field, 1000, true)
    }

    if (key === 'internalNotes') {
      return nullableText(field, 2000, true)
    }

    if (
      key === 'allowPartialSettlement' ||
      key === 'allowOverpayment' ||
      key === 'requireCreditApproval'
    ) {
      return typeof field === 'boolean'
    }

    return false
  })
}

export function isPartyAccountListRequest(
  value: unknown
): value is PartyAccountListRequest {
  return record(value) &&
    only(value, [
      'partyId', 'page', 'pageSize',
      'accountType', 'status', 'legalEntityId'
    ]) &&
    id(value.partyId) &&
    integer(value.page, 1, 100000) &&
    integer(value.pageSize, 1, 50) &&
    (
      !Object.hasOwn(value, 'accountType') ||
      value.accountType === 'ALL' ||
      oneOf(value.accountType, PARTY_ACCOUNT_TYPES)
    ) &&
    (
      !Object.hasOwn(value, 'status') ||
      value.status === 'ALL' ||
      oneOf(value.status, PARTY_ACCOUNT_STATUSES)
    ) &&
    (
      !Object.hasOwn(value, 'legalEntityId') ||
      id(value.legalEntityId)
    )
}

export function isCreatePartyAccountRequest(
  value: unknown
): value is CreatePartyAccountRequest {
  if (
    !record(value) ||
    !id(value.partyId) ||
    !id(value.legalEntityId) ||
    !oneOf(value.accountType, PARTY_ACCOUNT_TYPES) ||
    typeof value.currencyCode !== 'string' ||
    !CURRENCY_CODE.test(value.currencyCode) ||
    (
      Object.hasOwn(value, 'accountCode') &&
      (
        typeof value.accountCode !== 'string' ||
        !ACCOUNT_CODE.test(value.accountCode)
      )
    )
  ) return false

  const values = Object.fromEntries(
    Object.entries(value).filter(([key]) =>
      ![
        'partyId',
        'legalEntityId',
        'currencyCode',
        'accountCode',
        'accountType'
      ].includes(key)
    )
  )

  return valuesValid(values)
}

export function isUpdatePartyAccountRequest(
  value: unknown
): value is UpdatePartyAccountRequest {
  return record(value) &&
    exact(value, [
      'partyId', 'partyAccountId', 'version', 'changes'
    ]) &&
    id(value.partyId) &&
    id(value.partyAccountId) &&
    integer(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    record(value.changes) &&
    Object.keys(value.changes).length > 0 &&
    valuesValid(value.changes)
}

export function isChangePartyAccountStatusRequest(
  value: unknown
): value is ChangePartyAccountStatusRequest {
  return record(value) &&
    only(value, [
      'partyId', 'partyAccountId',
      'version', 'status', 'reasonCode'
    ]) &&
    id(value.partyId) &&
    id(value.partyAccountId) &&
    integer(value.version, 1, Number.MAX_SAFE_INTEGER) &&
    oneOf(value.status, PARTY_ACCOUNT_MUTABLE_STATUSES) &&
    (
      !Object.hasOwn(value, 'reasonCode') ||
      value.reasonCode === null ||
      (
        typeof value.reasonCode === 'string' &&
        REASON_CODE.test(value.reasonCode)
      )
    )
}

export interface PartyAccountOptionsRequest {
  readonly partyId: string
}

export interface PartyAccountOptions {
  readonly entities: readonly {
    id: string
    name: string
    defaultCurrencyCode: string | null
  }[]

  readonly currencies: readonly {
    code: string
    name: string
    minorUnits: number
  }[]

  readonly accountTypes: readonly PartyAccountType[]
}

export function isPartyAccountOptionsRequest(
  value: unknown
): value is PartyAccountOptionsRequest {
  return record(value) &&
    exact(value, ['partyId']) &&
    id(value.partyId)
}

export function partyMinorToDecimal(
  value: string,
  scale: number
): string {
  if (
    !/^-?(0|[1-9][0-9]{0,18})$/.test(value) ||
    !integer(scale, 0, 9)
  ) {
    throw new Error('INVALID_MONEY')
  }

  const amount = BigInt(value)

  if (
    amount < -9223372036854775808n ||
    amount > 9223372036854775807n
  ) {
    throw new Error('INVALID_MONEY')
  }

  const digits =
    (amount < 0n ? -amount : amount)
      .toString()
      .padStart(scale + 1, '0')

  return (amount < 0n ? '-' : '') + (
    scale === 0
      ? digits
      : `${digits.slice(0, -scale)}.${digits.slice(-scale)}`
  )
}

export function partyDecimalToMinor(
  value: string,
  scale: number
): string | null {
  if (
    !integer(scale, 0, 9) ||
    value.length > 40
  ) return null

  const normalized = value.trim()
    .replace(/[۰-۹٠-٩]/g, (digit) => {
      const point = digit.charCodeAt(0)

      return String(
        point >= 0x06f0
          ? point - 0x06f0
          : point - 0x0660
      )
    })
    .replace('٫', '.')

  if (!/^[0-9]+(?:\.[0-9]+)?$/.test(normalized)) {
    return null
  }

  const [whole, fraction = ''] = normalized.split('.')

  if (fraction.length > scale) {
    return null
  }

  const amount =
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')

  return amount <= 9223372036854775807n
    ? amount.toString()
    : null
}
/** Positive means money owed in the account's direction. Never net different currencies. */
export function partyAccountNormalMinor(type:PartyAccountType,debit:bigint,credit:bigint):bigint{
  return type==='RECEIVABLE'?debit-credit:credit-debit
}
