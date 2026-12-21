// src/shared/contracts/party-lifecycle.ts

export const PARTY_LIFECYCLE_METHODS = {
  GET: 'parties.lifecycle.get',
  VERIFICATION: 'parties.lifecycle.verification',
  ARCHIVE: 'parties.lifecycle.archive',
  MERGE: 'parties.lifecycle.merge',
  DELETE: 'parties.lifecycle.delete'
} as const

export const PARTY_VERIFICATION_ACTIONS = [
  'REQUEST', 'VERIFY', 'REJECT', 'EXPIRE'
] as const

export type PartyVerificationAction =
  (typeof PARTY_VERIFICATION_ACTIONS)[number]

export const PARTY_DEPENDENCY_KEYS = [
  'contacts',
  'addresses',
  'roles',
  'outgoingRelationships',
  'incomingRelationships',
  'accounts',
  'creditTerms',
  'salesOrders',
  'salesInvoices',
  'salesReturns',
  'deliveryNotes',
  'purchaseOrders',
  'purchaseInvoices',
  'purchaseReturns',
  'payments',
  'refunds',
  'expenses',
  'mergedParties'
] as const

export type PartyDependencyKey =
  (typeof PARTY_DEPENDENCY_KEYS)[number]

export function partyArchiveBlockers(
  dependencies: Readonly<Record<PartyDependencyKey, number>>,
  hasProtectedRole: boolean
): PartyDependencyKey[] {
  return PARTY_DEPENDENCY_KEYS.filter((key) => {
    if (key === 'contacts' || key === 'addresses') {
      return false
    }

    if (key === 'roles') {
      return hasProtectedRole
    }

    return dependencies[key] > 0
  })
}

export type PartyLifecycleStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'BLOCKED'
  | 'INACTIVE'
  | 'MERGED'
  | 'ARCHIVED'

export type PartyLifecycleVerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED'

export interface PartyLifecycleGetRequest {
  readonly partyId: string
}

export interface PartyVerificationRequest {
  readonly partyId: string
  readonly version: number
  readonly action: PartyVerificationAction
  readonly reference?: string
  readonly expiresAt?: string | null
}

export interface PartyArchiveRequest {
  readonly partyId: string
  readonly version: number
}

export interface PartyMergeRequest {
  readonly sourcePartyId: string
  readonly targetPartyId: string
  readonly sourceVersion: number
  readonly targetVersion: number
  readonly reasonCode: string
}

export interface PartyLifecycleSnapshot {
  readonly partyId: string
  readonly tenantId: string
  readonly version: number
  readonly status: PartyLifecycleStatus
  readonly verificationStatus: PartyLifecycleVerificationStatus
  readonly verificationReference: string | null
  readonly verifiedAt: string | null
  readonly verificationExpiresAt: string | null
  readonly mergedIntoPartyId: string | null
  readonly mergeReasonCode: string | null
  readonly mergedAt: string | null
  readonly archivedAt: string | null
  readonly isSystemProtected: boolean
  readonly blockers: readonly PartyDependencyKey[]
  readonly archiveBlockers: readonly PartyDependencyKey[]
  readonly canArchive: boolean
  readonly canMergeSource: boolean
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const REFERENCE =
  /^[A-Za-z0-9][A-Za-z0-9._:/-]{3,119}$/

const REASON =
  /^[A-Z][A-Z0-9_-]{2,39}$/

const ISO_UTC =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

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

function exact(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
}

function allowed(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return Object.keys(value).every(
    (field) => fields.includes(field)
  )
}

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function version(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1
}

function date(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !ISO_UTC.test(value)
  ) return false

  const parsed = new Date(value)

  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString() === value
}

export function isPartyLifecycleGetRequest(
  value: unknown
): value is PartyLifecycleGetRequest {
  return record(value) &&
    exact(value, ['partyId']) &&
    id(value.partyId)
}

export function isPartyVerificationRequest(
  value: unknown
): value is PartyVerificationRequest {
  if (
    !record(value) ||
    !allowed(value, [
      'partyId', 'version', 'action', 'reference', 'expiresAt'
    ]) ||
    !id(value.partyId) ||
    !version(value.version) ||
    !PARTY_VERIFICATION_ACTIONS.some(
      (action) => action === value.action
    )
  ) return false

  if (value.action === 'VERIFY') {
    return typeof value.reference === 'string' &&
      REFERENCE.test(value.reference) &&
      (
        !Object.hasOwn(value, 'expiresAt') ||
        value.expiresAt === null ||
        date(value.expiresAt)
      )
  }

  if (value.action === 'REJECT') {
    return exact(value, [
      'partyId', 'version', 'action', 'reference'
    ]) &&
      typeof value.reference === 'string' &&
      REFERENCE.test(value.reference)
  }

  return exact(value, ['partyId', 'version', 'action'])
}

export function isPartyArchiveRequest(
  value: unknown
): value is PartyArchiveRequest {
  return record(value) &&
    exact(value, ['partyId', 'version']) &&
    id(value.partyId) &&
    version(value.version)
}

export function isPartyMergeRequest(
  value: unknown
): value is PartyMergeRequest {
  return record(value) &&
    exact(value, [
      'sourcePartyId',
      'targetPartyId',
      'sourceVersion',
      'targetVersion',
      'reasonCode'
    ]) &&
    id(value.sourcePartyId) &&
    id(value.targetPartyId) &&
    value.sourcePartyId !== value.targetPartyId &&
    version(value.sourceVersion) &&
    version(value.targetVersion) &&
    typeof value.reasonCode === 'string' &&
    REASON.test(value.reasonCode)
}