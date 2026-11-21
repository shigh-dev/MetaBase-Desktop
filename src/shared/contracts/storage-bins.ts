import {
  WAREHOUSE_FIELD_VALIDATORS,
  hasExactWarehouseKeys,
  hasOnlyWarehouseKeys,
  isWarehouseInteger,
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

export const STORAGE_BIN_METHODS = {
  LIST: 'warehouses.bins.list',
  GET: 'warehouses.bins.get',
  CREATE: 'warehouses.bins.create',
  UPDATE: 'warehouses.bins.update',
  STATUS: 'warehouses.bins.status'
} as const

export const STORAGE_BIN_TYPES = [
  'STANDARD', 'PICK_FACE', 'BULK', 'PALLET', 'SHELF',
  'COLD_STORAGE', 'HIGH_VALUE', 'RETURNS', 'DAMAGED', 'OTHER'
] as const
export type StorageBinType = (typeof STORAGE_BIN_TYPES)[number]

export const STORAGE_BIN_STATUSES = [
  'ACTIVE', 'INACTIVE', 'BLOCKED', 'QUARANTINE', 'ARCHIVED'
] as const
export type StorageBinStatus = (typeof STORAGE_BIN_STATUSES)[number]

export interface StorageBinEditableFields {
  readonly name?: string | null
  readonly description?: string | null
  readonly type?: StorageBinType
  readonly barcode?: string | null
  readonly positionLabel?: string | null
  readonly shelfLevel?: number | null
  readonly positionIndex?: number | null
  readonly isDefault?: boolean
  readonly allowPicking?: boolean
  readonly allowPutaway?: boolean
  readonly allowReservations?: boolean
  readonly allowMixedProducts?: boolean
  readonly allowMixedLots?: boolean
  readonly requiresQualityInspection?: boolean
  readonly isQuarantineBin?: boolean
  readonly capacityWeightGrams?: string | null
  readonly capacityVolumeCubicMm?: string | null
  readonly capacityItemCount?: string | null
  readonly minimumTemperatureMilliCelsius?: number | null
  readonly maximumTemperatureMilliCelsius?: number | null
  readonly operationalSettings?: { readonly [key: string]: WarehouseJsonValue } | null
  readonly sortOrder?: number
}

export interface CreateStorageBinRequest extends StorageBinEditableFields {
  readonly warehouseId: string
  readonly storageLocationId: string
  readonly code: string
}

export interface UpdateStorageBinRequest {
  readonly storageBinId: string
  readonly version: number
  readonly changes: StorageBinEditableFields
}

export interface StorageBinIdRequest {
  readonly storageBinId: string
}

export interface StorageBinStatusRequest extends StorageBinIdRequest {
  readonly version: number
  readonly status: StorageBinStatus
  readonly reasonCode?: string | null
}

export interface StorageBinListRequest {
  readonly warehouseId: string
  readonly storageLocationId: string
  readonly page: number
  readonly pageSize: number
  readonly search?: string
  readonly type?: StorageBinType | 'ALL'
  readonly status?: StorageBinStatus | 'ALL'
}

export interface StorageBinRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId: string
  readonly code: string
  readonly name: string | null
  readonly description: string | null
  readonly type: StorageBinType
  readonly status: StorageBinStatus
  readonly barcode: string | null
  readonly barcodeNormalized: string | null
  readonly positionLabel: string | null
  readonly shelfLevel: number | null
  readonly positionIndex: number | null
  readonly isDefault: boolean
  readonly isSystemProtected: boolean
  readonly allowPicking: boolean
  readonly allowPutaway: boolean
  readonly allowReservations: boolean
  readonly allowMixedProducts: boolean
  readonly allowMixedLots: boolean
  readonly requiresQualityInspection: boolean
  readonly isQuarantineBin: boolean
  readonly capacityWeightGrams: string | null
  readonly capacityVolumeCubicMm: string | null
  readonly capacityItemCount: string | null
  readonly minimumTemperatureMilliCelsius: number | null
  readonly maximumTemperatureMilliCelsius: number | null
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

export interface StorageBinListResult {
  readonly items: readonly StorageBinRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

const flag = WAREHOUSE_FIELD_VALIDATORS.flag
const capacity = WAREHOUSE_FIELD_VALIDATORS.capacity
const temperature = (v: unknown): boolean =>
  v === null || isWarehouseInteger(v, -273_150, 2_000_000)

export const STORAGE_BIN_EDIT_VALIDATORS = {
  name: (v: unknown) => isWarehouseNullableString(v, 160),
  description: WAREHOUSE_FIELD_VALIDATORS.description,
  type: (v: unknown) => isWarehouseOneOf(v, STORAGE_BIN_TYPES),
  barcode: (v: unknown) => isWarehouseNullableString(v, 120),
  positionLabel: (v: unknown) => isWarehouseNullableString(v, 100),
  shelfLevel: (v: unknown) => v === null || isWarehouseInteger(v, 0, 1_000_000),
  positionIndex: (v: unknown) => v === null || isWarehouseInteger(v, 0, 1_000_000),
  isDefault: flag,
  allowPicking: flag,
  allowPutaway: flag,
  allowReservations: flag,
  allowMixedProducts: flag,
  allowMixedLots: flag,
  requiresQualityInspection: flag,
  isQuarantineBin: flag,
  capacityWeightGrams: capacity,
  capacityVolumeCubicMm: capacity,
  capacityItemCount: capacity,
  minimumTemperatureMilliCelsius: temperature,
  maximumTemperatureMilliCelsius: temperature,
  operationalSettings: WAREHOUSE_FIELD_VALIDATORS.json,
  sortOrder: WAREHOUSE_FIELD_VALIDATORS.sortOrder
} as const

export function isCreateStorageBinRequest(value: unknown): value is CreateStorageBinRequest {
  if (!isWarehouseRecord(value) || !hasOnlyWarehouseKeys(value,
      ['warehouseId', 'storageLocationId', 'code', ...Object.keys(STORAGE_BIN_EDIT_VALIDATORS)]) ||
      !isWarehouseUuid(value.warehouseId) || !isWarehouseUuid(value.storageLocationId) ||
      !WAREHOUSE_FIELD_VALIDATORS.code(value.code)) {
    return false
  }
  const changes = Object.fromEntries(Object.entries(value).filter(([key]) =>
    key !== 'warehouseId' && key !== 'storageLocationId' && key !== 'code'
  ))
  return validateWarehouseFields(changes, STORAGE_BIN_EDIT_VALIDATORS, false) &&
    isStorageBinTemperatureRangeValid(value)
}

export function isUpdateStorageBinRequest(value: unknown): value is UpdateStorageBinRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, ['storageBinId', 'version', 'changes']) &&
    isWarehouseUuid(value.storageBinId) && isWarehouseVersion(value.version) &&
    isWarehouseRecord(value.changes) &&
    validateWarehouseFields(value.changes, STORAGE_BIN_EDIT_VALIDATORS, true) &&
    isStorageBinTemperatureRangeValid(value.changes)
}

export function isStorageBinTemperatureRangeValid(value: {
  readonly minimumTemperatureMilliCelsius?: unknown
  readonly maximumTemperatureMilliCelsius?: unknown
}): boolean {
  const low = value.minimumTemperatureMilliCelsius
  const high = value.maximumTemperatureMilliCelsius
  return typeof low !== 'number' || typeof high !== 'number' || low <= high
}

export function isStorageBinIdRequest(value: unknown): value is StorageBinIdRequest {
  return isWarehouseRecord(value) && hasExactWarehouseKeys(value, ['storageBinId']) &&
    isWarehouseUuid(value.storageBinId)
}

export function isStorageBinStatusRequest(value: unknown): value is StorageBinStatusRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, ['storageBinId', 'version', 'status', 'reasonCode']) &&
    isWarehouseUuid(value.storageBinId) && isWarehouseVersion(value.version) &&
    isWarehouseOneOf(value.status, STORAGE_BIN_STATUSES) &&
    isWarehouseOptionalField(value, 'reasonCode', (v) => isWarehouseNullableString(v, 120, true))
}

export function isStorageBinListRequest(value: unknown): value is StorageBinListRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, [
      'warehouseId', 'storageLocationId', 'page', 'pageSize', 'search', 'type', 'status'
    ]) &&
    isWarehouseUuid(value.warehouseId) && isWarehouseUuid(value.storageLocationId) &&
    isWarehousePagination(value) &&
    isWarehouseOptionalField(value, 'search', (v) => isWarehouseString(v, 120)) &&
    isWarehouseOptionalField(value, 'type', (v) =>
      v === 'ALL' || isWarehouseOneOf(v, STORAGE_BIN_TYPES)) &&
    isWarehouseOptionalField(value, 'status', (v) =>
      v === 'ALL' || isWarehouseOneOf(v, STORAGE_BIN_STATUSES))
}
