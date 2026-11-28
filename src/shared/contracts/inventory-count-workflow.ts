// src/shared/contracts/inventory-count-workflow.ts
import {
  hasExactInventoryKeys,
  hasOnlyInventoryKeys,
  isInventoryCode,
  isInventoryOneOf,
  isInventoryRecord,
  isInventoryUuid,
  isInventoryVersion,
  isInventoryWarehouseScope,
  isInventoryNullableUuid,
  isInventoryOptional
} from './inventory-validation'

import {
  isStockCountLineMeasurement,
  STOCK_COUNT_TYPES
} from './stock-adjustments-counts'

import type {
  StockCountLineMeasurement,
  StockCountType
} from './stock-adjustments-counts'

export const INVENTORY_COUNT_WORKFLOW_METHODS = {
  CREATE: 'inventory.counts.create',
  START: 'inventory.counts.start',
  MEASURE: 'inventory.counts.measure',
  REVIEW: 'inventory.counts.review',
  SUBMIT: 'inventory.counts.submit',
  APPROVE: 'inventory.counts.approve',
  POST: 'inventory.counts.post'
} as const

export const MAX_COUNT_PRODUCTS = 50

export interface InventoryCountCreateRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId?: string | null
  readonly productIds?: readonly string[]
  readonly countCode: string
  readonly type: StockCountType
  readonly isBlindCount: boolean
}

export interface InventoryCountVersionRequest {
  readonly countId: string
  readonly version: number
}

export interface InventoryCountMeasureRequest
  extends InventoryCountVersionRequest {
  readonly measurement: StockCountLineMeasurement
}

export interface InventoryCountReviewRequest
  extends InventoryCountVersionRequest {
  readonly lineId: string
  readonly lineVersion: number
  readonly accept: boolean
  readonly reasonCode: string
}

export function isCountProductSelection(
  value: unknown
): value is string[] {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_COUNT_PRODUCTS &&
    value.every(isInventoryUuid) &&
    new Set(
      value.map(id => id.toLowerCase())
    ).size === value.length
}

export function countSelectionDraft(
  ids: readonly string[]
): string {
  if (!isCountProductSelection(ids)) {
    throw new TypeError('INVALID_COUNT_SELECTION')
  }

  return `selected:v1:${[...ids].sort().join(',')}`
}

export function readCountSelection(
  value: string
): string[] | null {
  if (value.length > 2000) return null

  const match =
    /^selected:v1:([^:]+)$/.exec(value) ??
    /^selected:v2:([^:]+):[0-9]+:[0-9a-f]{64}$/.exec(value)

  if (!match) return null

  const ids = match[1].split(',')

  return isCountProductSelection(ids) &&
    [...ids].sort().join(',') === match[1]
      ? ids
      : null
}

export function isInventoryCountCreateRequest(
  input: unknown
): input is InventoryCountCreateRequest {
  return isInventoryRecord(input) &&
    hasOnlyInventoryKeys(input, [
      'legalEntityId',
      'branchId',
      'warehouseId',
      'storageLocationId',
      'countCode',
      'type',
      'isBlindCount',
      'productIds'
    ]) &&
    isInventoryWarehouseScope(input) &&
    isInventoryCode(input.countCode) &&
    isInventoryOneOf(input.type, STOCK_COUNT_TYPES) &&
    typeof input.isBlindCount === 'boolean' &&
    isInventoryOptional(
      input,
      'storageLocationId',
      isInventoryNullableUuid
    ) &&
    isInventoryOptional(
      input,
      'productIds',
      isCountProductSelection
    ) &&
    (
      !Object.hasOwn(input, 'productIds') ||
      (
        input.type !== 'OPENING' &&
        input.type !== 'FULL'
      )
    )
}

export function isInventoryCountVersionRequest(
  input: unknown
): input is InventoryCountVersionRequest {
  return isInventoryRecord(input) &&
    hasExactInventoryKeys(input, [
      'countId',
      'version'
    ]) &&
    isInventoryUuid(input.countId) &&
    isInventoryVersion(input.version)
}

export function isInventoryCountMeasureRequest(
  input: unknown
): input is InventoryCountMeasureRequest {
  return isInventoryRecord(input) &&
    hasExactInventoryKeys(input, [
      'countId',
      'version',
      'measurement'
    ]) &&
    isInventoryUuid(input.countId) &&
    isInventoryVersion(input.version) &&
    isStockCountLineMeasurement(input.measurement)
}

export function isInventoryCountReviewRequest(
  input: unknown
): input is InventoryCountReviewRequest {
  return isInventoryRecord(input) &&
    hasExactInventoryKeys(input, [
      'countId',
      'version',
      'lineId',
      'lineVersion',
      'accept',
      'reasonCode'
    ]) &&
    isInventoryUuid(input.countId) &&
    isInventoryVersion(input.version) &&
    isInventoryUuid(input.lineId) &&
    isInventoryVersion(input.lineVersion) &&
    typeof input.accept === 'boolean' &&
    isInventoryCode(input.reasonCode)
}