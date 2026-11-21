import {
  WAREHOUSE_FIELD_VALIDATORS,
  hasExactWarehouseKeys,
  hasOnlyWarehouseKeys,
  isWarehouseNullableString,
  isWarehouseOneOf,
  isWarehouseOptionalField,
  isWarehousePagination,
  isWarehouseRecord,
  isWarehouseString,
  isWarehouseUuid,
  isWarehouseVersion,
  validateWarehouseFields
} from './warehouse-validation'
import type { WarehouseJsonValue } from './warehouse-validation'

export const STORAGE_LOCATION_METHODS = {
  LIST: 'warehouses.locations.list',
  GET: 'warehouses.locations.get',
  CREATE: 'warehouses.locations.create',
  UPDATE: 'warehouses.locations.update',
  STATUS: 'warehouses.locations.status'
} as const

export const STORAGE_LOCATION_TYPES = [
  'GENERAL', 'RECEIVING', 'STORAGE', 'PICKING', 'BULK', 'STAGING',
  'SHIPPING', 'RETURNS', 'QUARANTINE', 'DAMAGED', 'COLD_STORAGE', 'OTHER'
] as const
export type StorageLocationType = (typeof STORAGE_LOCATION_TYPES)[number]

export const STORAGE_LOCATION_STATUSES = ['ACTIVE', 'INACTIVE', 'BLOCKED', 'ARCHIVED'] as const
export type StorageLocationStatus = (typeof STORAGE_LOCATION_STATUSES)[number]

export interface StorageLocationEditableFields {
  readonly name?: string
  readonly description?: string | null
  readonly type?: StorageLocationType
  readonly floorCode?: string | null
  readonly zoneCode?: string | null
  readonly aisleCode?: string | null
  readonly rackCode?: string | null
  readonly sectionCode?: string | null
  readonly isDefault?: boolean
  readonly allowReceiving?: boolean
  readonly allowShipping?: boolean
  readonly allowPicking?: boolean
  readonly allowPutaway?: boolean
  readonly allowReservations?: boolean
  readonly allowMixedProducts?: boolean
  readonly allowMixedLots?: boolean
  readonly requiresQualityInspection?: boolean
  readonly isQuarantineLocation?: boolean
  readonly capacityWeightGrams?: string | null
  readonly capacityVolumeCubicMm?: string | null
  readonly capacityPalletCount?: number | null
  readonly barcode?: string | null
  readonly operationalSettings?: { readonly [key: string]: WarehouseJsonValue } | null
  readonly sortOrder?: number
}

export interface CreateStorageLocationRequest extends StorageLocationEditableFields {
  readonly warehouseId: string
  readonly code: string
  readonly name: string
}

export interface UpdateStorageLocationRequest {
  readonly storageLocationId: string
  readonly version: number
  readonly changes: StorageLocationEditableFields
}

export interface StorageLocationIdRequest {
  readonly storageLocationId: string
}

export interface StorageLocationStatusRequest extends StorageLocationIdRequest {
  readonly version: number
  readonly status: StorageLocationStatus
  readonly reasonCode?: string | null
}

export interface StorageLocationListRequest {
  readonly warehouseId: string
  readonly page: number
  readonly pageSize: number
  readonly search?: string
  readonly type?: StorageLocationType | 'ALL'
  readonly status?: StorageLocationStatus | 'ALL'
  readonly zoneCode?: string
}

export interface StorageLocationRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly code: string
  readonly name: string
  readonly normalizedName: string | null
  readonly description: string | null
  readonly type: StorageLocationType
  readonly status: StorageLocationStatus
  readonly floorCode: string | null
  readonly zoneCode: string | null
  readonly aisleCode: string | null
  readonly rackCode: string | null
  readonly sectionCode: string | null
  readonly locationPath: string | null
  readonly isDefault: boolean
  readonly isSystemProtected: boolean
  readonly allowReceiving: boolean
  readonly allowShipping: boolean
  readonly allowPicking: boolean
  readonly allowPutaway: boolean
  readonly allowReservations: boolean
  readonly allowMixedProducts: boolean
  readonly allowMixedLots: boolean
  readonly requiresQualityInspection: boolean
  readonly isQuarantineLocation: boolean
  readonly capacityWeightGrams: string | null
  readonly capacityVolumeCubicMm: string | null
  readonly capacityPalletCount: number | null
  readonly hasBins: boolean
  readonly barcode: string | null
  readonly barcodeNormalized: string | null
  readonly operationalSettings: WarehouseJsonValue | null
  readonly operationalSettingsVersion: number
  readonly sortOrder: number
  readonly version: number
  readonly statusReasonCode: string | null
  readonly activatedAt: string | null
  readonly blockedAt: string | null
  readonly deactivatedAt: string | null
  readonly archivedAt: string | null
  readonly lastStockCountAt: string | null
  readonly lastActivityAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface StorageLocationListResult {
  readonly items: readonly StorageLocationRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

const flag = WAREHOUSE_FIELD_VALIDATORS.flag
const capacity = WAREHOUSE_FIELD_VALIDATORS.capacity
const nullableZone = (v: unknown): boolean => isWarehouseNullableString(v, 40)

export const STORAGE_LOCATION_EDIT_VALIDATORS = {
  name: WAREHOUSE_FIELD_VALIDATORS.name,
  description: WAREHOUSE_FIELD_VALIDATORS.description,
  type: (v: unknown) => isWarehouseOneOf(v, STORAGE_LOCATION_TYPES),
  floorCode: nullableZone,
  zoneCode: nullableZone,
  aisleCode: nullableZone,
  rackCode: nullableZone,
  sectionCode: nullableZone,
  isDefault: flag,
  allowReceiving: flag,
  allowShipping: flag,
  allowPicking: flag,
  allowPutaway: flag,
  allowReservations: flag,
  allowMixedProducts: flag,
  allowMixedLots: flag,
  requiresQualityInspection: flag,
  isQuarantineLocation: flag,
  capacityWeightGrams: capacity,
  capacityVolumeCubicMm: capacity,
  capacityPalletCount: WAREHOUSE_FIELD_VALIDATORS.capacityPallets,
  barcode: (v: unknown) => isWarehouseNullableString(v, 120),
  operationalSettings: WAREHOUSE_FIELD_VALIDATORS.json,
  sortOrder: WAREHOUSE_FIELD_VALIDATORS.sortOrder
} as const

export function isCreateStorageLocationRequest(value: unknown): value is CreateStorageLocationRequest {
  if (!isWarehouseRecord(value) ||
      !hasOnlyWarehouseKeys(value, ['warehouseId', 'code', ...Object.keys(STORAGE_LOCATION_EDIT_VALIDATORS)]) ||
      !isWarehouseUuid(value.warehouseId) || !WAREHOUSE_FIELD_VALIDATORS.code(value.code) ||
      !WAREHOUSE_FIELD_VALIDATORS.name(value.name)) {
    return false
  }
  const changes = Object.fromEntries(Object.entries(value).filter(([key]) =>
    key !== 'warehouseId' && key !== 'code'
  ))
  return validateWarehouseFields(changes, STORAGE_LOCATION_EDIT_VALIDATORS, true)
}

export function isUpdateStorageLocationRequest(value: unknown): value is UpdateStorageLocationRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, ['storageLocationId', 'version', 'changes']) &&
    isWarehouseUuid(value.storageLocationId) && isWarehouseVersion(value.version) &&
    isWarehouseRecord(value.changes) &&
    validateWarehouseFields(value.changes, STORAGE_LOCATION_EDIT_VALIDATORS, true)
}

export function isStorageLocationIdRequest(value: unknown): value is StorageLocationIdRequest {
  return isWarehouseRecord(value) && hasExactWarehouseKeys(value, ['storageLocationId']) &&
    isWarehouseUuid(value.storageLocationId)
}

export function isStorageLocationStatusRequest(value: unknown): value is StorageLocationStatusRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, ['storageLocationId', 'version', 'status', 'reasonCode']) &&
    isWarehouseUuid(value.storageLocationId) && isWarehouseVersion(value.version) &&
    isWarehouseOneOf(value.status, STORAGE_LOCATION_STATUSES) &&
    isWarehouseOptionalField(value, 'reasonCode', (v) => isWarehouseNullableString(v, 120, true))
}

export function isStorageLocationListRequest(value: unknown): value is StorageLocationListRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, ['warehouseId', 'page', 'pageSize', 'search', 'type', 'status', 'zoneCode']) &&
    isWarehouseUuid(value.warehouseId) && isWarehousePagination(value) &&
    isWarehouseOptionalField(value, 'search', (v) => isWarehouseString(v, 120)) &&
    isWarehouseOptionalField(value, 'type', (v) =>
      v === 'ALL' || isWarehouseOneOf(v, STORAGE_LOCATION_TYPES)) &&
    isWarehouseOptionalField(value, 'status', (v) =>
      v === 'ALL' || isWarehouseOneOf(v, STORAGE_LOCATION_STATUSES)) &&
    isWarehouseOptionalField(value, 'zoneCode', (v) => isWarehouseString(v, 40, true))
}
