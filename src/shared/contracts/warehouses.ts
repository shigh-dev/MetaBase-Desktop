import {
  WAREHOUSE_FIELD_VALIDATORS,
  hasExactWarehouseKeys,
  hasOnlyWarehouseKeys,
  isWarehouseCountry,
  isWarehouseEmail,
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

export const WAREHOUSE_METHODS = {
  LIST: 'warehouses.core.list',
  GET: 'warehouses.core.get',
  CREATE: 'warehouses.core.create',
  UPDATE: 'warehouses.core.update',
  STATUS: 'warehouses.core.status'
} as const

export const WAREHOUSE_TYPES = [
  'MAIN', 'RETAIL_BACKROOM', 'DISTRIBUTION', 'WHOLESALE',
  'TRANSIT', 'RETURNS', 'QUARANTINE', 'VIRTUAL', 'OTHER'
] as const
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number]

export const WAREHOUSE_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'] as const
export type WarehouseStatus = (typeof WAREHOUSE_STATUSES)[number]

export const WAREHOUSE_CHANGEABLE_STATUSES = ['ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'] as const
export type WarehouseChangeableStatus = (typeof WAREHOUSE_CHANGEABLE_STATUSES)[number]

export interface WarehouseEditableFields {
  readonly name?: string
  readonly description?: string | null
  readonly type?: WarehouseType
  readonly isDefault?: boolean
  readonly allowReceiving?: boolean
  readonly allowShipping?: boolean
  readonly allowTransfers?: boolean
  readonly allowReservations?: boolean
  readonly allowSalesFulfillment?: boolean
  readonly allowPurchaseReceiving?: boolean
  readonly requireLocationTracking?: boolean
  readonly requireBinTracking?: boolean
  readonly allowMixedProducts?: boolean
  readonly allowMixedLots?: boolean
  readonly isQuarantineWarehouse?: boolean
  readonly isVirtualWarehouse?: boolean
  readonly capacityWeightGrams?: string | null
  readonly capacityVolumeCubicMm?: string | null
  readonly capacityPalletCount?: number | null
  readonly addressLine1?: string | null
  readonly addressLine2?: string | null
  readonly district?: string | null
  readonly city?: string | null
  readonly province?: string | null
  readonly countryCode?: string | null
  readonly latitudeE7?: number | null
  readonly longitudeE7?: number | null
  readonly contactPersonName?: string | null
  readonly contactPhone?: string | null
  readonly contactEmail?: string | null
  readonly operatingHours?: { readonly [key: string]: WarehouseJsonValue } | null
  readonly operationalSettings?: { readonly [key: string]: WarehouseJsonValue } | null
  readonly sortOrder?: number
}

export interface CreateWarehouseRequest extends WarehouseEditableFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly code: string
  readonly name: string
}

export interface UpdateWarehouseRequest {
  readonly warehouseId: string
  readonly version: number
  readonly changes: WarehouseEditableFields
}

export interface WarehouseIdRequest {
  readonly warehouseId: string
}

export interface WarehouseStatusRequest extends WarehouseIdRequest {
  readonly version: number
  readonly status: WarehouseChangeableStatus
  readonly reasonCode?: string | null
}

export interface WarehouseListRequest {
  readonly page: number
  readonly pageSize: number
  readonly legalEntityId?: string
  readonly branchId?: string
  readonly search?: string
  readonly type?: WarehouseType | 'ALL'
  readonly status?: WarehouseStatus | 'ALL'
}

export interface WarehouseRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly code: string
  readonly name: string
  readonly normalizedName: string | null
  readonly description: string | null
  readonly type: WarehouseType
  readonly status: WarehouseStatus
  readonly isDefault: boolean
  readonly isSystemProtected: boolean
  readonly allowReceiving: boolean
  readonly allowShipping: boolean
  readonly allowTransfers: boolean
  readonly allowReservations: boolean
  readonly allowSalesFulfillment: boolean
  readonly allowPurchaseReceiving: boolean
  readonly requireLocationTracking: boolean
  readonly requireBinTracking: boolean
  readonly allowMixedProducts: boolean
  readonly allowMixedLots: boolean
  readonly isQuarantineWarehouse: boolean
  readonly isVirtualWarehouse: boolean
  readonly capacityWeightGrams: string | null
  readonly capacityVolumeCubicMm: string | null
  readonly capacityPalletCount: number | null
  readonly addressLine1: string | null
  readonly addressLine2: string | null
  readonly district: string | null
  readonly city: string | null
  readonly province: string | null
  readonly countryCode: string | null
  readonly latitudeE7: number | null
  readonly longitudeE7: number | null
  readonly contactPersonName: string | null
  readonly contactPhone: string | null
  readonly contactEmail: string | null
  readonly operatingHours: WarehouseJsonValue | null
  readonly operationalSettings: WarehouseJsonValue | null
  readonly operationalSettingsVersion: number
  readonly externalReference: string | null
  readonly sourceKey: string | null
  readonly sortOrder: number
  readonly version: number
  readonly statusReasonCode: string | null
  readonly activatedAt: string | null
  readonly pausedAt: string | null
  readonly closedAt: string | null
  readonly archivedAt: string | null
  readonly lastStockCountAt: string | null
  readonly lastReconciledAt: string | null
  readonly lastActivityAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface WarehouseListResult {
  readonly items: readonly WarehouseRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

const flag = WAREHOUSE_FIELD_VALIDATORS.flag
const label = WAREHOUSE_FIELD_VALIDATORS.nullableLabel
const capacity = WAREHOUSE_FIELD_VALIDATORS.capacity

export const WAREHOUSE_EDIT_VALIDATORS = {
  name: WAREHOUSE_FIELD_VALIDATORS.name,
  description: WAREHOUSE_FIELD_VALIDATORS.description,
  type: (v: unknown) => isWarehouseOneOf(v, WAREHOUSE_TYPES),
  isDefault: flag,
  allowReceiving: flag,
  allowShipping: flag,
  allowTransfers: flag,
  allowReservations: flag,
  allowSalesFulfillment: flag,
  allowPurchaseReceiving: flag,
  requireLocationTracking: flag,
  requireBinTracking: flag,
  allowMixedProducts: flag,
  allowMixedLots: flag,
  isQuarantineWarehouse: flag,
  isVirtualWarehouse: flag,
  capacityWeightGrams: capacity,
  capacityVolumeCubicMm: capacity,
  capacityPalletCount: WAREHOUSE_FIELD_VALIDATORS.capacityPallets,
  addressLine1: (v: unknown) => isWarehouseNullableString(v, 200),
  addressLine2: (v: unknown) => isWarehouseNullableString(v, 200),
  district: label,
  city: label,
  province: label,
  countryCode: (v: unknown) => v === null || isWarehouseCountry(v),
  latitudeE7: (v: unknown) => v === null || isWarehouseInteger(v, -900_000_000, 900_000_000),
  longitudeE7: (v: unknown) => v === null || isWarehouseInteger(v, -1_800_000_000, 1_800_000_000),
  contactPersonName: (v: unknown) => isWarehouseNullableString(v, 160),
  contactPhone: (v: unknown) => isWarehouseNullableString(v, 40),
  contactEmail: (v: unknown) => v === null || isWarehouseEmail(v),
  operatingHours: WAREHOUSE_FIELD_VALIDATORS.json,
  operationalSettings: WAREHOUSE_FIELD_VALIDATORS.json,
  sortOrder: WAREHOUSE_FIELD_VALIDATORS.sortOrder
} as const

const createFields = ['legalEntityId', 'branchId', 'code', ...Object.keys(WAREHOUSE_EDIT_VALIDATORS)]

export function isCreateWarehouseRequest(value: unknown): value is CreateWarehouseRequest {
  if (!isWarehouseRecord(value) || !hasOnlyWarehouseKeys(value, createFields)) return false
  if (!isWarehouseUuid(value.legalEntityId) || !isWarehouseUuid(value.branchId) ||
      !WAREHOUSE_FIELD_VALIDATORS.code(value.code) || !WAREHOUSE_FIELD_VALIDATORS.name(value.name)) {
    return false
  }
  const changes = Object.fromEntries(Object.entries(value).filter(([key]) =>
    key !== 'legalEntityId' && key !== 'branchId' && key !== 'code'
  ))
  return validateWarehouseFields(changes, WAREHOUSE_EDIT_VALIDATORS, true)
}

export function isUpdateWarehouseRequest(value: unknown): value is UpdateWarehouseRequest {
  return isWarehouseRecord(value) && hasExactWarehouseKeys(value, ['warehouseId', 'version', 'changes']) &&
    isWarehouseUuid(value.warehouseId) && isWarehouseVersion(value.version) &&
    isWarehouseRecord(value.changes) &&
    validateWarehouseFields(value.changes, WAREHOUSE_EDIT_VALIDATORS, true)
}

export function isWarehouseIdRequest(value: unknown): value is WarehouseIdRequest {
  return isWarehouseRecord(value) && hasExactWarehouseKeys(value, ['warehouseId']) &&
    isWarehouseUuid(value.warehouseId)
}

export function isWarehouseStatusRequest(value: unknown): value is WarehouseStatusRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, ['warehouseId', 'version', 'status', 'reasonCode']) &&
    isWarehouseUuid(value.warehouseId) && isWarehouseVersion(value.version) &&
    isWarehouseOneOf(value.status, WAREHOUSE_CHANGEABLE_STATUSES) &&
    isWarehouseOptionalField(value, 'reasonCode',
      (v) => isWarehouseNullableString(v, 120, true))
}

export function isWarehouseListRequest(value: unknown): value is WarehouseListRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, ['page', 'pageSize', 'legalEntityId', 'branchId', 'search', 'type', 'status']) &&
    isWarehousePagination(value) &&
    isWarehouseOptionalField(value, 'legalEntityId', isWarehouseUuid) &&
    isWarehouseOptionalField(value, 'branchId', isWarehouseUuid) &&
    isWarehouseOptionalField(value, 'search', (v) => isWarehouseString(v, 120)) &&
    isWarehouseOptionalField(value, 'type', (v) => v === 'ALL' || isWarehouseOneOf(v, WAREHOUSE_TYPES)) &&
    isWarehouseOptionalField(value, 'status', (v) => v === 'ALL' || isWarehouseOneOf(v, WAREHOUSE_STATUSES))
}
