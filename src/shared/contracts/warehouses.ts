// src/shared/contracts/warehouses.ts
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
  PREVIEW: 'warehouses.core.preview',
  CENTRAL: 'warehouses.core.central',
  CREATE: 'warehouses.core.create',
  UPDATE: 'warehouses.core.update',
  DELETE: 'warehouses.core.delete'
} as const

export const WAREHOUSE_TYPES = [
  'MAIN', 'RETAIL_BACKROOM', 'DISTRIBUTION',
  'WHOLESALE', 'TRANSIT', 'RETURNS',
  'QUARANTINE', 'VIRTUAL', 'OTHER'
] as const

export type WarehouseType = (typeof WAREHOUSE_TYPES)[number]

export const WAREHOUSE_STATUSES = [
  'DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'
] as const

export type WarehouseStatus = (typeof WAREHOUSE_STATUSES)[number]

export const WAREHOUSE_CHANGEABLE_STATUSES = [
  'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'
] as const

export type WarehouseChangeableStatus =
  (typeof WAREHOUSE_CHANGEABLE_STATUSES)[number]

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
  readonly operatingHours?: {
    readonly [key: string]: WarehouseJsonValue
  } | null
  readonly operationalSettings?: {
    readonly [key: string]: WarehouseJsonValue
  } | null
  readonly sortOrder?: number
}

export interface WarehouseRegistrationScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface CreateWarehouseRequest
  extends WarehouseRegistrationScope {
  readonly name: string
  readonly description?: string | null
  readonly addressLine1?: string | null
  readonly isDefault?: boolean
}

export interface WarehouseRegistrationPreview
  extends WarehouseRegistrationScope {
  readonly tenantId: string
  readonly code: string
  readonly canActivate: boolean
}

export const MAX_WAREHOUSE_SEQUENCE_ROWS = 10_000

export function nextWarehouseCode(
  codes: readonly string[]
): string | null {
  if (codes.length > MAX_WAREHOUSE_SEQUENCE_ROWS) return null

  let maximum = 0n

  for (const code of codes) {
    const match = /^WHS-([0-9]{1,36})$/i.exec(code)

    if (!match) continue

    const number = BigInt(match[1])

    if (number > maximum) {
      maximum = number
    }
  }

  const code =
    `WHS-${(maximum + 1n).toString().padStart(6, '0')}`

  return WAREHOUSE_FIELD_VALIDATORS.code(code)
    ? code
    : null
}

export function isWarehouseRegistrationScope(
  value: unknown
): value is WarehouseRegistrationScope {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, [
      'legalEntityId', 'branchId'
    ]) &&
    isWarehouseUuid(value.legalEntityId) &&
    isWarehouseUuid(value.branchId)
}

export function isWarehouseRegistrationCode(
  value: unknown
): value is string {
  return typeof value === 'string' &&
    /^WHS-[0-9]{6,36}$/.test(value) &&
    BigInt(value.slice(4)) > 0n &&
    value ===
      `WHS-${BigInt(value.slice(4)).toString().padStart(6, '0')}`
}

export function isMatchingWarehouseRegistrationPreview(
  value: unknown,
  scope: WarehouseRegistrationScope,
  tenantId: string
): value is WarehouseRegistrationPreview {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, [
      'tenantId', 'legalEntityId',
      'branchId', 'code', 'canActivate'
    ]) &&
    value.tenantId === tenantId &&
    value.legalEntityId === scope.legalEntityId &&
    value.branchId === scope.branchId &&
    isWarehouseRegistrationCode(value.code) &&
    typeof value.canActivate === 'boolean'
}

export interface UpdateWarehouseRequest {
  readonly warehouseId: string
  readonly version: number
  readonly changes: WarehouseEditableFields
}

export interface WarehouseIdRequest {
  readonly warehouseId: string
}

export interface WarehouseDeleteRequest extends WarehouseIdRequest {
  readonly version: number
}

export const WAREHOUSE_DELETE_BLOCK_REASONS = [
  'PROTECTED', 'CENTRAL', 'DEPENDENCIES', 'STALE', 'ALREADY_DELETED'
] as const

export type WarehouseDeleteBlockReason = (typeof WAREHOUSE_DELETE_BLOCK_REASONS)[number]

export type WarehouseDeleteResult =
  | { readonly status: 'DELETED'; readonly record: WarehouseRecord }
  | { readonly status: 'BLOCKED'; readonly reason: WarehouseDeleteBlockReason }

export interface WarehouseStatusRequest
  extends WarehouseIdRequest {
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
  countryCode: (v: unknown) =>
    v === null || isWarehouseCountry(v),
  latitudeE7: (v: unknown) =>
    v === null || isWarehouseInteger(v, -900_000_000, 900_000_000),
  longitudeE7: (v: unknown) =>
    v === null || isWarehouseInteger(v, -1_800_000_000, 1_800_000_000),
  contactPersonName: (v: unknown) =>
    isWarehouseNullableString(v, 160),
  contactPhone: (v: unknown) =>
    isWarehouseNullableString(v, 40),
  contactEmail: (v: unknown) =>
    v === null || isWarehouseEmail(v),
  operatingHours: WAREHOUSE_FIELD_VALIDATORS.json,
  operationalSettings: WAREHOUSE_FIELD_VALIDATORS.json,
  sortOrder: WAREHOUSE_FIELD_VALIDATORS.sortOrder
} as const

export function isCreateWarehouseRequest(
  value: unknown
): value is CreateWarehouseRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, [
      'legalEntityId', 'branchId', 'name',
      'description', 'addressLine1', 'isDefault'
    ]) &&
    isWarehouseUuid(value.legalEntityId) &&
    isWarehouseUuid(value.branchId) &&
    WAREHOUSE_EDIT_VALIDATORS.name(value.name) &&
    isWarehouseOptionalField(
      value, 'description', WAREHOUSE_EDIT_VALIDATORS.description
    ) &&
    isWarehouseOptionalField(
      value, 'addressLine1', WAREHOUSE_EDIT_VALIDATORS.addressLine1
    ) &&
    isWarehouseOptionalField(
      value, 'isDefault', WAREHOUSE_EDIT_VALIDATORS.isDefault
    )
}

export function isUpdateWarehouseRequest(
  value: unknown
): value is UpdateWarehouseRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, [
      'warehouseId', 'version', 'changes'
    ]) &&
    isWarehouseUuid(value.warehouseId) &&
    isWarehouseVersion(value.version) &&
    isWarehouseRecord(value.changes) &&
    validateWarehouseFields(
      value.changes, WAREHOUSE_EDIT_VALIDATORS, true
    )
}

export function isWarehouseIdRequest(
  value: unknown
): value is WarehouseIdRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, ['warehouseId']) &&
    isWarehouseUuid(value.warehouseId)
}

export function isWarehouseDeleteRequest(value: unknown): value is WarehouseDeleteRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, ['warehouseId', 'version']) &&
    isWarehouseUuid(value.warehouseId) &&
    isWarehouseVersion(value.version)
}

export function isWarehouseDeleteResult(
  value: unknown, request: WarehouseDeleteRequest
): value is WarehouseDeleteResult {
  if (!isWarehouseRecord(value)) return false
  if (value.status === 'BLOCKED') {
    return hasExactWarehouseKeys(value, ['status', 'reason']) &&
      isWarehouseOneOf(value.reason, WAREHOUSE_DELETE_BLOCK_REASONS)
  }
  if (value.status !== 'DELETED' ||
      !hasExactWarehouseKeys(value, ['status', 'record']) ||
      !isWarehouseRecord(value.record)) return false
  const row = value.record
  return row.id === request.warehouseId &&
    isWarehouseUuid(row.tenantId) &&
    isWarehouseUuid(row.legalEntityId) &&
    isWarehouseUuid(row.branchId) &&
    isWarehouseVersion(row.version) &&
    row.version === request.version + 1 &&
    row.status === 'ARCHIVED' &&
    row.isDefault === false &&
    row.isSystemProtected === false &&
    typeof row.archivedAt === 'string' &&
    Number.isFinite(Date.parse(row.archivedAt)) &&
    typeof row.code === 'string' &&
    typeof row.name === 'string'
}

export function isWarehouseStatusRequest(
  value: unknown
): value is WarehouseStatusRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, [
      'warehouseId', 'version', 'status', 'reasonCode'
    ]) &&
    isWarehouseUuid(value.warehouseId) &&
    isWarehouseVersion(value.version) &&
    isWarehouseOneOf(
      value.status, WAREHOUSE_CHANGEABLE_STATUSES
    ) &&
    isWarehouseOptionalField(
      value, 'reasonCode',
      v => isWarehouseNullableString(v, 120, true)
    )
}

export function isWarehouseListRequest(
  value: unknown
): value is WarehouseListRequest {
  return isWarehouseRecord(value) &&
    hasOnlyWarehouseKeys(value, [
      'page', 'pageSize', 'legalEntityId',
      'branchId', 'search', 'type', 'status'
    ]) &&
    isWarehousePagination(value) &&
    isWarehouseOptionalField(
      value, 'legalEntityId', isWarehouseUuid
    ) &&
    isWarehouseOptionalField(
      value, 'branchId', isWarehouseUuid
    ) &&
    isWarehouseOptionalField(
      value, 'search', v => isWarehouseString(v, 120)
    ) &&
    isWarehouseOptionalField(
      value, 'type',
      v => v === 'ALL' || isWarehouseOneOf(v, WAREHOUSE_TYPES)
    ) &&
    isWarehouseOptionalField(
      value, 'status',
      v => v === 'ALL' || isWarehouseOneOf(v, WAREHOUSE_STATUSES)
    )
}

export const CENTRAL_WAREHOUSE_KEY =
  'metabaseCentralWarehouseId'

export type WarehouseCentralRequest = {
  readonly action: 'READ'
  readonly warehouseId: string
  readonly version: number
} | {
  readonly action: 'SET'
  readonly warehouseId: string
  readonly version: number
  readonly settingsVersion: number
  readonly confirmed: true
}

export interface WarehouseCentralState {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseVersion: number
  readonly settingsVersion: number
  readonly configured: boolean
  readonly isCentral: boolean
  readonly eligible: boolean
}

export function isWarehouseCentralRequest(
  value: unknown
): value is WarehouseCentralRequest {
  if (
    !isWarehouseRecord(value) ||
    !isWarehouseUuid(value.warehouseId) ||
    !isWarehouseVersion(value.version)
  ) return false

  if (value.action === 'READ') {
    return hasExactWarehouseKeys(value, [
      'action', 'warehouseId', 'version'
    ])
  }

  return value.action === 'SET' &&
    hasExactWarehouseKeys(value, [
      'action', 'warehouseId', 'version',
      'settingsVersion', 'confirmed'
    ]) &&
    isWarehouseVersion(value.settingsVersion) &&
    value.confirmed === true
}

export function readCentralWarehouseId(
  settings: unknown
): string | null | undefined {
  if (settings === null) return null

  if (!isWarehouseRecord(settings)) {
    return undefined
  }

  if (!Object.hasOwn(settings, CENTRAL_WAREHOUSE_KEY)) {
    return null
  }

  const value = settings[CENTRAL_WAREHOUSE_KEY]

  return value === null || isWarehouseUuid(value)
    ? value
    : undefined
}

export function isCentralWarehouseEligible(
  row: Pick<WarehouseRecord,
    'status' | 'type' | 'archivedAt' |
    'isVirtualWarehouse' | 'isQuarantineWarehouse' |
    'allowReceiving' | 'allowShipping' | 'allowTransfers' |
    'requireLocationTracking' | 'requireBinTracking'
  >
): boolean {
  return row.status === 'ACTIVE' &&
    row.archivedAt === null &&
    [
      'MAIN', 'RETAIL_BACKROOM',
      'DISTRIBUTION', 'WHOLESALE'
    ].includes(row.type) &&
    row.isVirtualWarehouse === false &&
    row.isQuarantineWarehouse === false &&
    row.allowReceiving === true &&
    row.allowShipping === true &&
    row.allowTransfers === true &&
    row.requireLocationTracking === false &&
    row.requireBinTracking === false
}

export function isMatchingWarehouseCentralState(
  value: unknown,
  row: WarehouseRecord
): value is WarehouseCentralState {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, [
      'id', 'tenantId', 'legalEntityId', 'branchId',
      'warehouseVersion', 'settingsVersion',
      'configured', 'isCentral', 'eligible'
    ]) &&
    value.id === row.id &&
    value.tenantId === row.tenantId &&
    value.legalEntityId === row.legalEntityId &&
    value.branchId === row.branchId &&
    value.warehouseVersion === row.version &&
    isWarehouseVersion(value.settingsVersion) &&
    typeof value.configured === 'boolean' &&
    typeof value.isCentral === 'boolean' &&
    typeof value.eligible === 'boolean' &&
    (!value.isCentral || value.configured) &&
    value.eligible === isCentralWarehouseEligible(row)
}