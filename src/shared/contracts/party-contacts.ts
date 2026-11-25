// src/shared/contracts/party-contacts.ts

import type { PartyPrivacyLevel } from './parties'
import { PARTY_PRIVACY_LEVELS } from './parties'

export const PARTY_CONTACT_METHODS = {
  LIST: 'parties.contacts.list',
  CREATE: 'parties.contacts.create',
  UPDATE: 'parties.contacts.update',
  STATUS: 'parties.contacts.status'
} as const

export const PARTY_CONTACT_TYPES = [
  'EMAIL', 'PHONE', 'MOBILE', 'WHATSAPP',
  'TELEGRAM', 'FAX', 'WEBSITE', 'OTHER'
] as const

export type PartyContactType = (typeof PARTY_CONTACT_TYPES)[number]

export const PARTY_CONTACT_STATUSES = [
  'ACTIVE', 'INACTIVE', 'ARCHIVED'
] as const

export type PartyContactStatus = (typeof PARTY_CONTACT_STATUSES)[number]

export type PartyContactVerificationStatus =
  'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REVOKED'

export interface PartyContactFields {
  readonly contactType: PartyContactType
  readonly value: string
  readonly label?: string | null
  readonly contactPersonName?: string | null
  readonly department?: string | null
  readonly extensionNumber?: string | null
  readonly isPrimary?: boolean
  readonly isPreferred?: boolean
  readonly isBillingContact?: boolean
  readonly isSalesContact?: boolean
  readonly isPurchasingContact?: boolean
  readonly privacyLevel?: PartyPrivacyLevel
  readonly sortOrder?: number
}

export interface PartyContactRecord {
  readonly id: string
  readonly tenantId: string
  readonly partyId: string
  readonly contactType: PartyContactType
  readonly status: PartyContactStatus
  readonly verificationStatus: PartyContactVerificationStatus
  readonly value: string
  readonly label: string | null
  readonly contactPersonName: string | null
  readonly department: string | null
  readonly extensionNumber: string | null
  readonly isPrimary: boolean
  readonly isPreferred: boolean
  readonly isBillingContact: boolean
  readonly isSalesContact: boolean
  readonly isPurchasingContact: boolean
  readonly privacyLevel: PartyPrivacyLevel
  readonly sortOrder: number
  readonly version: number
  readonly verifiedAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyContactListRequest {
  readonly partyId: string
  readonly page: number
  readonly pageSize: number
  readonly status?: PartyContactStatus | 'ALL'
}

export interface PartyContactListResult {
  readonly items: readonly PartyContactRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

export interface CreatePartyContactRequest extends PartyContactFields {
  readonly partyId: string
}

export interface UpdatePartyContactRequest {
  readonly partyId: string
  readonly contactId: string
  readonly version: number
  readonly changes: Partial<PartyContactFields>
}

export interface ChangePartyContactStatusRequest {
  readonly partyId: string
  readonly contactId: string
  readonly version: number
  readonly status: PartyContactStatus
}

export const PARTY_CONTACT_FIELD_NAMES = [
  'contactType', 'value', 'label', 'contactPersonName', 'department',
  'extensionNumber', 'isPrimary', 'isPreferred', 'isBillingContact',
  'isSalesContact', 'isPurchasingContact', 'privacyLevel', 'sortOrder'
] as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const TELEGRAM = /^@?[a-zA-Z][a-zA-Z0-9_]{4,31}$/
const PHONE = /^\+?[0-9]{5,15}$/

const TEXT_LIMITS = {
  label: 100,
  contactPersonName: 150,
  department: 100,
  extensionNumber: 20
} as const

const FLAGS = [
  'isPrimary', 'isPreferred', 'isBillingContact',
  'isSalesContact', 'isPurchasingContact'
] as const

export function normalizeContactDigits(value: string): string {
  return value.normalize('NFKC').replace(/[۰-۹٠-٩]/g, (digit) => {
    const point = digit.charCodeAt(0)
    return String(point >= 0x06f0 ? point - 0x06f0 : point - 0x0660)
  })
}

export function isTelephoneContact(type: PartyContactType): boolean {
  return ['PHONE', 'MOBILE', 'WHATSAPP', 'FAX'].includes(type)
}

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function validKeys(
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  return Object.keys(value).every((key) => keys.includes(key))
}

function exactKeys(
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  return Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
}

function oneOf<const T extends string>(
  value: unknown,
  values: readonly T[]
): value is T {
  return typeof value === 'string' &&
    values.some((item) => item === value)
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function version(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) && value > 0
}

function optionalText(value: unknown, max: number): boolean {
  return value === null ||
    (typeof value === 'string' &&
      value.length <= max &&
      !CONTROL.test(value))
}

export function normalizePartyContactValue(
  type: PartyContactType,
  value: string
): string | null {
  if (
    typeof value !== 'string' ||
    value.length > 500 ||
    CONTROL.test(value)
  ) return null

  const text = value.normalize('NFKC').trim()

  if (text.length < 1 || text.length > 500) {
    return null
  }

  if (type === 'EMAIL') {
    return text.length <= 254 && EMAIL.test(text)
      ? text.toLowerCase()
      : null
  }

  if (isTelephoneContact(type)) {
    const digits = normalizeContactDigits(text)

    if (!/^[+0-9().\s-]+$/.test(digits)) {
      return null
    }

    const compact = digits.replace(/[().\s-]/g, '')

    return PHONE.test(compact) ? compact : null
  }

  if (type === 'TELEGRAM') {
    return TELEGRAM.test(text)
      ? `@${text.replace(/^@/, '').toLowerCase()}`
      : null
  }

  if (type === 'WEBSITE') {
    try {
      const url = new URL(text)

      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.hostname.length < 3 ||
        /\s/.test(text)
      ) return null

      url.hash = ''

      return url.toString().length <= 500
        ? url.toString()
        : null
    } catch {
      return null
    }
  }

  return text.length <= 256
    ? text.toLocaleLowerCase('en')
    : null
}

function validFields(
  fields: Record<string, unknown>,
  requireTypeAndValue: boolean
): boolean {
  if (!validKeys(fields, PARTY_CONTACT_FIELD_NAMES)) {
    return false
  }

  if (
    requireTypeAndValue &&
    (
      !Object.hasOwn(fields, 'contactType') ||
      !Object.hasOwn(fields, 'value')
    )
  ) return false

  for (const [key, value] of Object.entries(fields)) {
    if (key === 'contactType') {
      if (!oneOf(value, PARTY_CONTACT_TYPES)) return false
    } else if (key === 'value') {
      if (
        typeof value !== 'string' ||
        value.trim().length < 1 ||
        value.length > 500 ||
        CONTROL.test(value)
      ) return false
    } else if (Object.hasOwn(TEXT_LIMITS, key)) {
      if (!optionalText(
        value,
        TEXT_LIMITS[key as keyof typeof TEXT_LIMITS]
      )) return false
    } else if (FLAGS.some((flag) => flag === key)) {
      if (typeof value !== 'boolean') return false
    } else if (key === 'privacyLevel') {
      if (!oneOf(value, PARTY_PRIVACY_LEVELS)) return false
    } else if (key === 'sortOrder') {
      if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < -10_000 ||
        value > 10_000
      ) return false
    } else {
      return false
    }
  }

  if (
    requireTypeAndValue ||
    ('contactType' in fields && 'value' in fields)
  ) {
    return normalizePartyContactValue(
      fields.contactType as PartyContactType,
      fields.value as string
    ) !== null
  }

  return true
}

export function isPartyContactListRequest(
  value: unknown
): value is PartyContactListRequest {
  return record(value) &&
    validKeys(value, ['partyId', 'page', 'pageSize', 'status']) &&
    id(value.partyId) &&
    Number.isSafeInteger(value.page) &&
    (value.page as number) >= 1 &&
    (value.page as number) <= 1_000_000 &&
    Number.isSafeInteger(value.pageSize) &&
    (value.pageSize as number) >= 1 &&
    (value.pageSize as number) <= 100 &&
    (
      !Object.hasOwn(value, 'status') ||
      value.status === 'ALL' ||
      oneOf(value.status, PARTY_CONTACT_STATUSES)
    )
}

export function isCreatePartyContactRequest(
  value: unknown
): value is CreatePartyContactRequest {
  if (!record(value) || !id(value.partyId)) return false

  const fields = Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== 'partyId')
  )

  return validFields(fields, true)
}

export function isUpdatePartyContactRequest(
  value: unknown
): value is UpdatePartyContactRequest {
  if (
    !record(value) ||
    !exactKeys(value, ['partyId', 'contactId', 'version', 'changes']) ||
    !id(value.partyId) ||
    !id(value.contactId) ||
    !version(value.version) ||
    !record(value.changes) ||
    Object.keys(value.changes).length === 0
  ) return false

  return validFields(value.changes, false)
}

export function isChangePartyContactStatusRequest(
  value: unknown
): value is ChangePartyContactStatusRequest {
  return record(value) &&
    exactKeys(value, ['partyId', 'contactId', 'version', 'status']) &&
    id(value.partyId) &&
    id(value.contactId) &&
    version(value.version) &&
    oneOf(value.status, PARTY_CONTACT_STATUSES)
}