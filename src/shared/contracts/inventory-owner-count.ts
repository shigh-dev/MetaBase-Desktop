// src/shared/contracts/inventory-owner-count.ts
import {
  hasExactInventoryKeys,
  isInventoryRecord,
  isInventoryUuid,
  isInventoryVersion,
  isInventoryText
} from './inventory-validation'

export const INVENTORY_OWNER_COUNT_METHODS = {
  POLICY: 'inventory.counts.owner-policy',
  POST: 'inventory.counts.owner-post'
} as const

export type OwnerCountPolicyRequest = {
  readonly action: 'READ'
  readonly countId: string
  readonly version: number
} | {
  readonly action: 'SET'
  readonly countId: string
  readonly version: number
  readonly settingsVersion: number
  readonly requireApproval: boolean
  readonly confirmed: true
}

export interface OwnerCountPolicy {
  readonly countId: string
  readonly countVersion: number
  readonly tenantId: string
  readonly legalEntityId: string
  readonly settingsVersion: number
  readonly requireApproval: boolean
  readonly soleOwner: boolean
}

export interface OwnerCountPostRequest {
  readonly countId: string
  readonly version: number
  readonly settingsVersion: number
  readonly reason: string
  readonly confirmed: true
}

export function isOwnerCountPolicyRequest(
  v: unknown
): v is OwnerCountPolicyRequest {
  if (
    !isInventoryRecord(v) ||
    !isInventoryUuid(v.countId) ||
    !isInventoryVersion(v.version)
  ) return false

  if (v.action === 'READ') {
    return hasExactInventoryKeys(v, [
      'action',
      'countId',
      'version'
    ])
  }

  return v.action === 'SET' &&
    hasExactInventoryKeys(v, [
      'action',
      'countId',
      'version',
      'settingsVersion',
      'requireApproval',
      'confirmed'
    ]) &&
    isInventoryVersion(v.settingsVersion) &&
    typeof v.requireApproval === 'boolean' &&
    v.confirmed === true
}

export function isOwnerCountPostRequest(
  v: unknown
): v is OwnerCountPostRequest {
  return isInventoryRecord(v) &&
    hasExactInventoryKeys(v, [
      'countId',
      'version',
      'settingsVersion',
      'reason',
      'confirmed'
    ]) &&
    isInventoryUuid(v.countId) &&
    isInventoryVersion(v.version) &&
    isInventoryVersion(v.settingsVersion) &&
    isInventoryText(v.reason, 500, true) &&
    v.confirmed === true
}

export function isMatchingOwnerCountPolicy(
  v: unknown,
  count: {
    id: string
    version: number
    tenantId: string
    legalEntityId: string
  }
): v is OwnerCountPolicy {
  return isInventoryRecord(v) &&
    v.countId === count.id &&
    v.countVersion === count.version &&
    v.tenantId === count.tenantId &&
    v.legalEntityId === count.legalEntityId &&
    isInventoryVersion(v.settingsVersion) &&
    typeof v.requireApproval === 'boolean' &&
    typeof v.soleOwner === 'boolean'
}