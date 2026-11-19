import { isCurrencyCode } from './money'

export const PARTIES_METHODS = {
  LIST: 'parties.core.list',
  GET: 'parties.core.get',
  CREATE: 'parties.core.create',
  UPDATE: 'parties.core.update',
  STATUS: 'parties.core.status'
} as const

export const PARTY_TYPES = ['PERSON', 'ORGANIZATION'] as const
export type PartyType = (typeof PARTY_TYPES)[number]

export const PARTY_STATUSES = [
  'DRAFT', 'ACTIVE', 'ON_HOLD', 'BLOCKED', 'INACTIVE', 'MERGED', 'ARCHIVED'
] as const
export type PartyStatus = (typeof PARTY_STATUSES)[number]

export const PARTY_OPERATIONAL_STATUSES = [
  'ACTIVE', 'ON_HOLD', 'BLOCKED', 'INACTIVE'
] as const
export type PartyOperationalStatus = (typeof PARTY_OPERATIONAL_STATUSES)[number]

export const PARTY_PRIVACY_LEVELS = ['TENANT', 'RESTRICTED', 'CONFIDENTIAL'] as const
export type PartyPrivacyLevel = (typeof PARTY_PRIVACY_LEVELS)[number]

export type PartyVerificationStatus =
  'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED'

export interface PartyCoreFields {
  readonly displayName: string
  readonly legalName?: string | null
  readonly tradingName?: string | null
  readonly shortName?: string | null
  readonly firstName?: string | null
  readonly middleName?: string | null
  readonly lastName?: string | null
  readonly preferredName?: string | null
  readonly organizationRegistrationNumber?: string | null
  readonly taxIdentificationNumber?: string | null
  readonly organizationType?: string | null
  readonly countryCode?: string | null
  readonly preferredLocale?: string | null
  readonly preferredCurrencyCode?: string | null
  readonly description?: string | null
  readonly internalNotes?: string | null
  readonly externalReference?: string | null
  readonly privacyLevel?: PartyPrivacyLevel
  readonly isSensitive?: boolean
}

export interface CreatePartyRequest extends PartyCoreFields {
  readonly code: string
  readonly type: PartyType
}

export interface UpdatePartyRequest {
  readonly partyId: string
  readonly version: number
  readonly changes: Partial<PartyCoreFields>
}

export interface PartyIdRequest {
  readonly partyId: string
}

export interface PartyListRequest {
  readonly page: number
  readonly pageSize: number
  readonly search?: string
  readonly type?: PartyType | 'ALL'
  readonly status?: PartyStatus | 'ALL'
}

export interface PartyStatusRequest extends PartyIdRequest {
  readonly version: number
  readonly status: PartyOperationalStatus
}

export interface PartyRecord {
  readonly id: string
  readonly tenantId: string
  readonly code: string
  readonly type: PartyType
  readonly status: PartyStatus
  readonly verificationStatus: PartyVerificationStatus
  readonly privacyLevel: PartyPrivacyLevel
  readonly isSensitive: boolean
  readonly isSystemProtected: boolean
  readonly displayName: string
  readonly legalName: string | null
  readonly tradingName: string | null
  readonly shortName: string | null
  readonly firstName: string | null
  readonly middleName: string | null
  readonly lastName: string | null
  readonly preferredName: string | null
  readonly organizationRegistrationNumber: string | null
  readonly taxIdentificationNumber: string | null
  readonly organizationType: string | null
  readonly countryCode: string | null
  readonly preferredLocale: string | null
  readonly preferredCurrencyCode: string | null
  readonly description: string | null
  readonly internalNotes: string | null
  readonly externalReference: string | null
  readonly sensitiveDetailsVisible: boolean
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly blockedAt: string | null
  readonly archivedAt: string | null
}

export interface PartyListResult {
  readonly items: readonly PartyRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CODE = /^[A-Z][A-Z0-9_-]{1,39}$/
const COUNTRY = /^[A-Z]{2}$/
const LOCALE = /^[a-z]{2}(?:-[A-Z]{2})?$/
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

const TEXT_LIMITS = {
  displayName: 160,
  legalName: 160,
  tradingName: 160,
  shortName: 100,
  firstName: 100,
  middleName: 100,
  lastName: 100,
  preferredName: 100,
  organizationRegistrationNumber: 80,
  taxIdentificationNumber: 80,
  organizationType: 80,
  description: 1000,
  internalNotes: 2000,
  externalReference: 120
} as const

export const PARTY_CORE_FIELDS = [
  'displayName', 'legalName', 'tradingName', 'shortName', 'firstName',
  'middleName', 'lastName', 'preferredName', 'organizationRegistrationNumber',
  'taxIdentificationNumber', 'organizationType', 'countryCode',
  'preferredLocale', 'preferredCurrencyCode', 'description', 'internalNotes',
  'externalReference', 'privacyLevel', 'isSensitive'
] as const

export type PartyCoreFieldName = (typeof PARTY_CORE_FIELDS)[number]

export const PARTY_SENSITIVE_FIELDS = [
  'organizationRegistrationNumber', 'taxIdentificationNumber',
  'internalNotes', 'externalReference'
] as const

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function keysAllowed(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
}

function oneOf<const T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && options.some((item) => item === value)
}

function text(value: unknown, max: number, required = false): boolean {
  return typeof value === 'string' && value.length <= max &&
    !CONTROL.test(value) && (!required || value.trim().length > 0)
}

function nullableText(value: unknown, max: number): boolean {
  return value === null || text(value, max)
}

function validCoreFields(value: Record<string, unknown>, requireDisplayName: boolean): boolean {
  if (!keysAllowed(value, PARTY_CORE_FIELDS)) return false
  if (requireDisplayName && !Object.hasOwn(value, 'displayName')) return false

  for (const [key, raw] of Object.entries(value)) {
    if (key === 'displayName') {
      if (!text(raw, TEXT_LIMITS.displayName, true)) return false
    } else if (Object.hasOwn(TEXT_LIMITS, key)) {
      if (!nullableText(raw, TEXT_LIMITS[key as keyof typeof TEXT_LIMITS])) return false
    } else if (key === 'countryCode') {
      if (raw !== null && (typeof raw !== 'string' || !COUNTRY.test(raw))) return false
    } else if (key === 'preferredLocale') {
      if (raw !== null && (typeof raw !== 'string' || !LOCALE.test(raw))) return false
    } else if (key === 'preferredCurrencyCode') {
      if (raw !== null && !isCurrencyCode(raw)) return false
    } else if (key === 'privacyLevel') {
      if (!oneOf(raw, PARTY_PRIVACY_LEVELS)) return false
    } else if (key === 'isSensitive') {
      if (typeof raw !== 'boolean') return false
    } else {
      return false
    }
  }
  return true
}

function positiveVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export function isPartyListRequest(value: unknown): value is PartyListRequest {
  if (!record(value) || !keysAllowed(value, ['page', 'pageSize', 'search', 'type', 'status'])) {
    return false
  }
  return Number.isSafeInteger(value.page) &&
    (value.page as number) >= 1 && (value.page as number) <= 1_000_000 &&
    Number.isSafeInteger(value.pageSize) &&
    (value.pageSize as number) >= 1 && (value.pageSize as number) <= 100 &&
    (!Object.hasOwn(value, 'search') || text(value.search, 120)) &&
    (!Object.hasOwn(value, 'type') || value.type === 'ALL' || oneOf(value.type, PARTY_TYPES)) &&
    (!Object.hasOwn(value, 'status') || value.status === 'ALL' || oneOf(value.status, PARTY_STATUSES))
}

export function isPartyIdRequest(value: unknown): value is PartyIdRequest {
  return record(value) && exactKeys(value, ['partyId']) && id(value.partyId)
}

export function isCreatePartyRequest(value: unknown): value is CreatePartyRequest {
  if (!record(value) || !keysAllowed(value, ['code', 'type', ...PARTY_CORE_FIELDS])) return false
  if (typeof value.code !== 'string' || !CODE.test(value.code) || !oneOf(value.type, PARTY_TYPES)) {
    return false
  }
  const fields = Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'code' && key !== 'type'))
  return validCoreFields(fields, true)
}

export function isUpdatePartyRequest(value: unknown): value is UpdatePartyRequest {
  return record(value) && exactKeys(value, ['partyId', 'version', 'changes']) &&
    id(value.partyId) && positiveVersion(value.version) && record(value.changes) &&
    Object.keys(value.changes).length > 0 && validCoreFields(value.changes, false)
}

export function isPartyStatusRequest(value: unknown): value is PartyStatusRequest {
  return record(value) && exactKeys(value, ['partyId', 'version', 'status']) &&
    id(value.partyId) && positiveVersion(value.version) &&
    oneOf(value.status, PARTY_OPERATIONAL_STATUSES)
}
