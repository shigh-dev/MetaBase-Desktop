// src/shared/contracts/party-roles.ts

export const PARTY_ROLE_METHODS = {
  LIST: 'parties.roles.list',
  CREATE: 'parties.roles.create',
  UPDATE: 'parties.roles.update',
  STATUS: 'parties.roles.status'
} as const

export const PARTY_ROLE_TYPES = [
  'CUSTOMER', 'SUPPLIER'
] as const

export type PartyRoleType = (typeof PARTY_ROLE_TYPES)[number]

export const PARTY_ROLE_STATUSES = [
  'ACTIVE', 'SUSPENDED', 'INACTIVE', 'ARCHIVED'
] as const

export type PartyRoleStatus = (typeof PARTY_ROLE_STATUSES)[number]

export interface PartyRoleValues {
  readonly roleCode?: string | null
  readonly description?: string | null
  readonly internalNotes?: string | null
  readonly isPreferred?: boolean
}

export interface PartyRoleRecord {
  readonly id: string
  readonly tenantId: string
  readonly partyId: string
  readonly roleType: PartyRoleType
  readonly status: PartyRoleStatus
  readonly roleCode: string | null
  readonly description: string | null
  readonly internalNotes: string | null
  readonly isPreferred: boolean
  readonly isSystemProtected: boolean
  readonly statusReasonCode: string | null
  readonly version: number
  readonly activatedAt: string
  readonly suspendedAt: string | null
  readonly deactivatedAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyRoleListRequest {
  readonly partyId: string
  readonly status?: PartyRoleStatus | 'ALL'
}

export interface PartyRoleListResult {
  readonly items: readonly PartyRoleRecord[]
}

export interface CreatePartyRoleRequest extends PartyRoleValues {
  readonly partyId: string
  readonly roleType: PartyRoleType
}

export interface UpdatePartyRoleRequest {
  readonly partyId: string
  readonly roleId: string
  readonly version: number
  readonly changes: PartyRoleValues
}

export interface ChangePartyRoleStatusRequest {
  readonly partyId: string
  readonly roleId: string
  readonly version: number
  readonly status: PartyRoleStatus
  readonly reasonCode?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const ROLE_CODE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

const REASON = /^[A-Z][A-Z0-9_]{0,39}$/

const MULTILINE_CONTROL =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const VALUE_FIELDS = [
  'roleCode', 'description', 'internalNotes', 'isPreferred'
] as const

function record(value: unknown): value is Record<string, unknown> {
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
  keys: readonly string[]
): boolean {
  return Object.keys(value).every((key) => keys.includes(key))
}

function exact(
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

function positiveVersion(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) && value > 0
}

function nullableText(
  value: unknown,
  maxLength: number
): boolean {
  return value === null ||
    (
      typeof value === 'string' &&
      value.length <= maxLength &&
      !MULTILINE_CONTROL.test(value)
    )
}

function valuesValid(value: Record<string, unknown>): boolean {
  if (!only(value, VALUE_FIELDS)) return false

  return Object.entries(value).every(([key, field]) => {
    if (key === 'roleCode') {
      return field === null ||
        (
          typeof field === 'string' &&
          ROLE_CODE.test(field)
        )
    }

    if (key === 'description') {
      return nullableText(field, 500)
    }

    if (key === 'internalNotes') {
      return nullableText(field, 2000)
    }

    if (key === 'isPreferred') {
      return typeof field === 'boolean'
    }

    return false
  })
}

export function isPartyRoleListRequest(
  value: unknown
): value is PartyRoleListRequest {
  return record(value) &&
    only(value, ['partyId', 'status']) &&
    id(value.partyId) &&
    (
      !Object.hasOwn(value, 'status') ||
      value.status === 'ALL' ||
      oneOf(value.status, PARTY_ROLE_STATUSES)
    )
}

export function isCreatePartyRoleRequest(
  value: unknown
): value is CreatePartyRoleRequest {
  if (
    !record(value) ||
    !id(value.partyId) ||
    !oneOf(value.roleType, PARTY_ROLE_TYPES)
  ) return false

  const values = Object.fromEntries(
    Object.entries(value).filter(
      ([key]) => key !== 'partyId' && key !== 'roleType'
    )
  )

  return valuesValid(values)
}

export function isUpdatePartyRoleRequest(
  value: unknown
): value is UpdatePartyRoleRequest {
  return record(value) &&
    exact(value, ['partyId', 'roleId', 'version', 'changes']) &&
    id(value.partyId) &&
    id(value.roleId) &&
    positiveVersion(value.version) &&
    record(value.changes) &&
    Object.keys(value.changes).length > 0 &&
    valuesValid(value.changes)
}

export function isChangePartyRoleStatusRequest(
  value: unknown
): value is ChangePartyRoleStatusRequest {
  return record(value) &&
    only(value, ['partyId', 'roleId', 'version', 'status', 'reasonCode']) &&
    id(value.partyId) &&
    id(value.roleId) &&
    positiveVersion(value.version) &&
    oneOf(value.status, PARTY_ROLE_STATUSES) &&
    (
      !Object.hasOwn(value, 'reasonCode') ||
      value.reasonCode === null ||
      (
        typeof value.reasonCode === 'string' &&
        REASON.test(value.reasonCode)
      )
    )
}