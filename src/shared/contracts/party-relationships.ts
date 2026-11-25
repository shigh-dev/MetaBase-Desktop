// src/shared/contracts/party-relationships.ts

export const PARTY_RELATIONSHIP_METHODS = {
  LIST: 'parties.relationships.list',
  CREATE: 'parties.relationships.create',
  UPDATE: 'parties.relationships.update',
  STATUS: 'parties.relationships.status'
} as const

export const PARTY_RELATIONSHIP_TYPES = [
  'PARENT_ORGANIZATION',
  'SUBSIDIARY',
  'AFFILIATE',
  'GROUP_MEMBER',
  'GUARANTOR',
  'GUARANTEED_BY',
  'REPRESENTATIVE',
  'REPRESENTED_BY',
  'REFERRAL',
  'RELATED_PARTY',
  'OTHER'
] as const

export type PartyRelationshipType =
  (typeof PARTY_RELATIONSHIP_TYPES)[number]

export const PARTY_RELATIONSHIP_STATUSES = [
  'ACTIVE', 'SUSPENDED', 'ENDED', 'REVOKED'
] as const

export type PartyRelationshipStatus =
  (typeof PARTY_RELATIONSHIP_STATUSES)[number]

export const PARTY_RELATIONSHIP_DIRECTIONS = [
  'ALL', 'OUTGOING', 'INCOMING'
] as const

export type PartyRelationshipDirection =
  (typeof PARTY_RELATIONSHIP_DIRECTIONS)[number]

export interface PartyRelationshipValues {
  readonly relationshipCode?: string | null
  readonly description?: string | null
  readonly internalNotes?: string | null
  readonly sourceReference?: string | null
  readonly supportingDocumentReference?: string | null
  readonly validFrom?: string
  readonly validUntil?: string | null
}

export interface PartyRelationshipRecord {
  readonly id: string
  readonly tenantId: string
  readonly sourcePartyId: string
  readonly targetPartyId: string
  readonly sourcePartyCode: string
  readonly sourcePartyName: string
  readonly targetPartyCode: string
  readonly targetPartyName: string
  readonly relationshipType: PartyRelationshipType
  readonly status: PartyRelationshipStatus
  readonly relationshipCode: string | null
  readonly description: string | null
  readonly internalNotes: string | null
  readonly sourceReference: string | null
  readonly supportingDocumentReference: string | null
  readonly validFrom: string
  readonly validUntil: string | null
  readonly isVerified: boolean
  readonly verifiedAt: string | null
  readonly suspendedAt: string | null
  readonly endedAt: string | null
  readonly revokedAt: string | null
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PartyRelationshipListRequest {
  readonly partyId: string
  readonly page: number
  readonly pageSize: number
  readonly direction?: PartyRelationshipDirection
  readonly status?: PartyRelationshipStatus | 'ALL'
  readonly relationshipType?: PartyRelationshipType | 'ALL'
}

export interface PartyRelationshipListResult {
  readonly items: readonly PartyRelationshipRecord[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export interface CreatePartyRelationshipRequest
  extends PartyRelationshipValues {
  readonly sourcePartyId: string
  readonly targetPartyId: string
  readonly relationshipType: PartyRelationshipType
}

export interface UpdatePartyRelationshipRequest {
  readonly partyId: string
  readonly relationshipId: string
  readonly version: number
  readonly changes: PartyRelationshipValues
}

export interface ChangePartyRelationshipStatusRequest {
  readonly partyId: string
  readonly relationshipId: string
  readonly version: number
  readonly status: PartyRelationshipStatus
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const CODE =
  /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

const CONTROL =
  /[\u0000-\u001f\u007f-\u009f]/

const MULTILINE_CONTROL =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const ISO =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/

const VALUE_FIELDS = [
  'relationshipCode',
  'description',
  'internalNotes',
  'sourceReference',
  'supportingDocumentReference',
  'validFrom',
  'validUntil'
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

  return prototype === Object.prototype ||
    prototype === null
}

function only(
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  return Object.keys(value).every(
    (key) => keys.includes(key)
  )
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
  choices: readonly T[]
): value is T {
  return typeof value === 'string' &&
    choices.some((choice) => choice === value)
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function version(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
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

function text(
  value: unknown,
  max: number
): boolean {
  return typeof value === 'string' &&
    value.length <= max &&
    !CONTROL.test(value)
}

function nullableText(
  value: unknown,
  max: number,
  multiline = false
): boolean {
  return value === null || (
    multiline
      ? typeof value === 'string' &&
        value.length <= max &&
        !MULTILINE_CONTROL.test(value)
      : text(value, max)
  )
}

function date(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !ISO.test(value)
  ) return false

  const time = new Date(value)

  return Number.isFinite(time.getTime()) &&
    (
      time.toISOString() === value ||
      time.toISOString().replace('.000Z', 'Z') === value
    )
}

function values(
  value: Record<string, unknown>,
  requireChanges: boolean
): boolean {
  if (
    !only(value, VALUE_FIELDS) ||
    (requireChanges && Object.keys(value).length === 0)
  ) return false

  if (!Object.entries(value).every(([key, field]) => {
    if (key === 'relationshipCode') {
      return field === null ||
        (
          typeof field === 'string' &&
          CODE.test(field)
        )
    }

    if (key === 'description') {
      return nullableText(field, 1000, true)
    }

    if (key === 'internalNotes') {
      return nullableText(field, 2000, true)
    }

    if (
      key === 'sourceReference' ||
      key === 'supportingDocumentReference'
    ) {
      return nullableText(field, 200)
    }

    if (key === 'validFrom') {
      return date(field)
    }

    if (key === 'validUntil') {
      return field === null || date(field)
    }

    return false
  })) return false

  if (
    value.validFrom !== undefined &&
    value.validUntil !== undefined &&
    value.validUntil !== null
  ) {
    return Date.parse(value.validFrom as string) <
      Date.parse(value.validUntil as string)
  }

  return true
}

export function isPartyRelationshipListRequest(
  value: unknown
): value is PartyRelationshipListRequest {
  return record(value) &&
    only(value, [
      'partyId',
      'page',
      'pageSize',
      'direction',
      'status',
      'relationshipType'
    ]) &&
    id(value.partyId) &&
    int(value.page, 1, 100000) &&
    int(value.pageSize, 1, 50) &&
    (
      !Object.hasOwn(value, 'direction') ||
      oneOf(value.direction, PARTY_RELATIONSHIP_DIRECTIONS)
    ) &&
    (
      !Object.hasOwn(value, 'status') ||
      value.status === 'ALL' ||
      oneOf(value.status, PARTY_RELATIONSHIP_STATUSES)
    ) &&
    (
      !Object.hasOwn(value, 'relationshipType') ||
      value.relationshipType === 'ALL' ||
      oneOf(value.relationshipType, PARTY_RELATIONSHIP_TYPES)
    )
}

export function isCreatePartyRelationshipRequest(
  value: unknown
): value is CreatePartyRelationshipRequest {
  if (
    !record(value) ||
    !id(value.sourcePartyId) ||
    !id(value.targetPartyId) ||
    value.sourcePartyId === value.targetPartyId ||
    !oneOf(value.relationshipType, PARTY_RELATIONSHIP_TYPES)
  ) return false

  const fields = Object.fromEntries(
    Object.entries(value).filter(
      ([key]) =>
        key !== 'sourcePartyId' &&
        key !== 'targetPartyId' &&
        key !== 'relationshipType'
    )
  )

  return values(fields, false)
}

export function isUpdatePartyRelationshipRequest(
  value: unknown
): value is UpdatePartyRelationshipRequest {
  return record(value) &&
    exact(value, [
      'partyId',
      'relationshipId',
      'version',
      'changes'
    ]) &&
    id(value.partyId) &&
    id(value.relationshipId) &&
    version(value.version) &&
    record(value.changes) &&
    values(value.changes, true)
}

export function isChangePartyRelationshipStatusRequest(
  value: unknown
): value is ChangePartyRelationshipStatusRequest {
  return record(value) &&
    exact(value, [
      'partyId',
      'relationshipId',
      'version',
      'status'
    ]) &&
    id(value.partyId) &&
    id(value.relationshipId) &&
    version(value.version) &&
    oneOf(value.status, PARTY_RELATIONSHIP_STATUSES)
}