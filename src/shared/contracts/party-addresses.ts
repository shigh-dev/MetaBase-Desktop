// src/shared/contracts/party-addresses.ts

import type { PartyPrivacyLevel } from './parties'
import { PARTY_PRIVACY_LEVELS } from './parties'
import { normalizePartyContactValue } from './party-contacts'

export const PARTY_ADDRESS_METHODS = {
  LIST: 'parties.addresses.list',
  CREATE: 'parties.addresses.create',
  UPDATE: 'parties.addresses.update',
  STATUS: 'parties.addresses.status'
} as const

export const PARTY_ADDRESS_TYPES = [
  'REGISTERED', 'HOME', 'OFFICE', 'BILLING', 'SHIPPING',
  'DELIVERY', 'PICKUP', 'WAREHOUSE', 'OTHER'
] as const

export type PartyAddressType = (typeof PARTY_ADDRESS_TYPES)[number]

export const PARTY_ADDRESS_STATUSES = [
  'ACTIVE', 'INACTIVE', 'ARCHIVED'
] as const

export type PartyAddressStatus = (typeof PARTY_ADDRESS_STATUSES)[number]

export interface PartyAddressFields {
  readonly addressType: PartyAddressType
  readonly addressLine1: string
  readonly countryCode: string
  readonly label?: string | null
  readonly recipientName?: string | null
  readonly organizationName?: string | null
  readonly contactPersonName?: string | null
  readonly contactPhone?: string | null
  readonly addressLine2?: string | null
  readonly landmark?: string | null
  readonly district?: string | null
  readonly city?: string | null
  readonly province?: string | null
  readonly stateOrRegion?: string | null
  readonly postalCode?: string | null
  readonly latitudeE7?: number | null
  readonly longitudeE7?: number | null
  readonly deliveryInstructions?: string | null
  readonly internalNotes?: string | null
  readonly isPrimary?: boolean
  readonly isDefaultBilling?: boolean
  readonly isDefaultShipping?: boolean
  readonly privacyLevel?: PartyPrivacyLevel
  readonly sortOrder?: number
}

export interface PartyAddressRecord {
  readonly id: string
  readonly tenantId: string
  readonly partyId: string
  readonly status: PartyAddressStatus
  readonly addressType: PartyAddressType
  readonly addressLine1: string
  readonly countryCode: string
  readonly label: string | null
  readonly recipientName: string | null
  readonly organizationName: string | null
  readonly contactPersonName: string | null
  readonly contactPhone: string | null
  readonly addressLine2: string | null
  readonly landmark: string | null
  readonly district: string | null
  readonly city: string | null
  readonly province: string | null
  readonly stateOrRegion: string | null
  readonly postalCode: string | null
  readonly latitudeE7: number | null
  readonly longitudeE7: number | null
  readonly deliveryInstructions: string | null
  readonly internalNotes: string | null
  readonly isPrimary: boolean
  readonly isDefaultBilling: boolean
  readonly isDefaultShipping: boolean
  readonly isVerified: boolean
  readonly verifiedAt: string | null
  readonly privacyLevel: PartyPrivacyLevel
  readonly sortOrder: number
  readonly version: number
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyAddressListRequest {
  readonly partyId: string
  readonly page: number
  readonly pageSize: number
  readonly status?: PartyAddressStatus | 'ALL'
}

export interface PartyAddressListResult {
  readonly items: readonly PartyAddressRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

export interface CreatePartyAddressRequest extends PartyAddressFields {
  readonly partyId: string
}

export interface UpdatePartyAddressRequest {
  readonly partyId: string
  readonly addressId: string
  readonly version: number
  readonly changes: Partial<PartyAddressFields>
}

export interface ChangePartyAddressStatusRequest {
  readonly partyId: string
  readonly addressId: string
  readonly version: number
  readonly status: PartyAddressStatus
}

export const PARTY_ADDRESS_FIELD_NAMES = [
  'addressType', 'addressLine1', 'countryCode', 'label', 'recipientName',
  'organizationName', 'contactPersonName', 'contactPhone', 'addressLine2',
  'landmark', 'district', 'city', 'province', 'stateOrRegion', 'postalCode',
  'latitudeE7', 'longitudeE7', 'deliveryInstructions', 'internalNotes',
  'isPrimary', 'isDefaultBilling', 'isDefaultShipping', 'privacyLevel', 'sortOrder'
] as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

const MULTILINE_CONTROL =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const COUNTRY = /^[A-Z]{2}$/

const LIMITS = {
  label: 100,
  recipientName: 150,
  organizationName: 180,
  contactPersonName: 150,
  contactPhone: 32,
  addressLine2: 300,
  landmark: 200,
  district: 100,
  city: 100,
  province: 100,
  stateOrRegion: 100,
  postalCode: 24,
  deliveryInstructions: 1000,
  internalNotes: 2000
} as const

const FLAGS = [
  'isPrimary', 'isDefaultBilling', 'isDefaultShipping'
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

function allowed(
  value: Record<string, unknown>,
  names: readonly string[]
): boolean {
  return Object.keys(value).every((name) => names.includes(name))
}

function exact(
  value: Record<string, unknown>,
  names: readonly string[]
): boolean {
  return Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
}

function oneOf<const T extends string>(
  value: unknown,
  options: readonly T[]
): value is T {
  return typeof value === 'string' &&
    options.some((item) => item === value)
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function version(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) && value > 0
}

function optionalText(
  value: unknown,
  length: number,
  multiline = false
): boolean {
  return value === null ||
    (
      typeof value === 'string' &&
      value.length <= length &&
      !(multiline ? MULTILINE_CONTROL : CONTROL).test(value)
    )
}

function coordinate(value: unknown, bound: number): boolean {
  return value === null ||
    (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      Math.abs(value) <= bound
    )
}

function fieldsValid(
  fields: Record<string, unknown>,
  required: boolean
): boolean {
  if (!allowed(fields, PARTY_ADDRESS_FIELD_NAMES)) return false

  if (
    required &&
    (
      !Object.hasOwn(fields, 'addressType') ||
      !Object.hasOwn(fields, 'addressLine1') ||
      !Object.hasOwn(fields, 'countryCode')
    )
  ) return false

  for (const [key, value] of Object.entries(fields)) {
    if (key === 'addressType') {
      if (!oneOf(value, PARTY_ADDRESS_TYPES)) return false
    } else if (key === 'addressLine1') {
      if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        value.length > 300 ||
        CONTROL.test(value)
      ) return false
    } else if (key === 'countryCode') {
      if (typeof value !== 'string' || !COUNTRY.test(value)) {
        return false
      }
    } else if (Object.hasOwn(LIMITS, key)) {
      if (!optionalText(
        value,
        LIMITS[key as keyof typeof LIMITS],
        key === 'deliveryInstructions' || key === 'internalNotes'
      )) return false

      if (
        key === 'contactPhone' &&
        value !== null &&
        value !== '' &&
        (
          typeof value !== 'string' ||
          normalizePartyContactValue('PHONE', value) === null
        )
      ) return false
    } else if (key === 'latitudeE7') {
      if (!coordinate(value, 900_000_000)) return false
    } else if (key === 'longitudeE7') {
      if (!coordinate(value, 1_800_000_000)) return false
    } else if (FLAGS.some((name) => name === key)) {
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

  if (required) {
    const hasLatitude =
      fields.latitudeE7 !== null &&
      fields.latitudeE7 !== undefined

    const hasLongitude =
      fields.longitudeE7 !== null &&
      fields.longitudeE7 !== undefined

    if (hasLatitude !== hasLongitude) return false
  }

  return true
}

export function isPartyAddressListRequest(
  value: unknown
): value is PartyAddressListRequest {
  return record(value) &&
    allowed(value, ['partyId', 'page', 'pageSize', 'status']) &&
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
      oneOf(value.status, PARTY_ADDRESS_STATUSES)
    )
}

export function isCreatePartyAddressRequest(
  value: unknown
): value is CreatePartyAddressRequest {
  if (!record(value) || !id(value.partyId)) return false

  const fields = Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== 'partyId')
  )

  return fieldsValid(fields, true)
}

export function isUpdatePartyAddressRequest(
  value: unknown
): value is UpdatePartyAddressRequest {
  return record(value) &&
    exact(value, ['partyId', 'addressId', 'version', 'changes']) &&
    id(value.partyId) &&
    id(value.addressId) &&
    version(value.version) &&
    record(value.changes) &&
    Object.keys(value.changes).length > 0 &&
    fieldsValid(value.changes, false)
}

export function isChangePartyAddressStatusRequest(
  value: unknown
): value is ChangePartyAddressStatusRequest {
  return record(value) &&
    exact(value, ['partyId', 'addressId', 'version', 'status']) &&
    id(value.partyId) &&
    id(value.addressId) &&
    version(value.version) &&
    oneOf(value.status, PARTY_ADDRESS_STATUSES)
}