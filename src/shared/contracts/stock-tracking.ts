import {
  hasOnlyInventoryKeys,
  isInventoryOneOf,
  isInventoryOptional,
  isInventoryPage,
  isInventoryRecord,
  isInventoryUuid,
  isInventoryWarehouseScope
} from './inventory-validation'
import type { InventoryPagedResult, InventoryWarehouseScope } from './inventory-validation'

export const STOCK_LOT_STATUSES = [
  'PENDING', 'ACTIVE', 'QUARANTINED', 'EXPIRED', 'RECALLED', 'DEPLETED', 'ARCHIVED'
] as const
export type StockLotStatus = (typeof STOCK_LOT_STATUSES)[number]

export const STOCK_LOT_QUALITY_STATUSES = [
  'UNKNOWN', 'PENDING_INSPECTION', 'RELEASED', 'QUARANTINED', 'REJECTED'
] as const
export type StockLotQualityStatus = (typeof STOCK_LOT_QUALITY_STATUSES)[number]

export const SERIAL_NUMBER_STATUSES = [
  'REGISTERED', 'AVAILABLE', 'RESERVED', 'IN_TRANSIT', 'SOLD', 'RETURNED',
  'QUARANTINED', 'DAMAGED', 'LOST', 'SCRAPPED', 'ARCHIVED'
] as const
export type SerialNumberStatus = (typeof SERIAL_NUMBER_STATUSES)[number]

export const SERIAL_NUMBER_SOURCES = [
  'PURCHASE', 'OPENING', 'RETURN', 'TRANSFER', 'MANUAL', 'IMPORT', 'OTHER'
] as const
export type SerialNumberSource = (typeof SERIAL_NUMBER_SOURCES)[number]

export const STOCK_TRACKING_METHODS = {
  LOT_LIST: 'inventory.lots.list',
  LOT_GET: 'inventory.lots.get',
  SERIAL_LIST: 'inventory.serials.list',
  SERIAL_GET: 'inventory.serials.get'
} as const

/** Warehouse-bound query: non-warehouse global lots require a separately authorized path. */
export interface StockLotListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly status?: StockLotStatus
  readonly qualityStatus?: StockLotQualityStatus
}

export interface StockLotIdRequest {
  readonly lotId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
}

export interface StockLotRecord {
  readonly id: string
  readonly tenantId: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string | null
  readonly legalEntityId: string | null
  readonly branchId: string | null
  readonly warehouseId: string | null
  readonly lotNumber: string
  readonly status: StockLotStatus
  readonly qualityStatus: StockLotQualityStatus
  readonly expiresOn: string | null
  readonly bestBeforeDate: string | null
  readonly isRecallAffected: boolean
  readonly requiresQualityInspection: boolean
  readonly version: number
}

export interface SerialNumberListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly lotId?: string
  readonly status?: SerialNumberStatus
}

export interface SerialNumberIdRequest {
  readonly serialNumberId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
}

export interface SerialNumberRecord {
  readonly id: string
  readonly tenantId: string
  readonly productId: string
  readonly productVariantId: string
  readonly lotId: string | null
  readonly legalEntityId: string | null
  readonly branchId: string | null
  readonly warehouseId: string | null
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
  readonly serialNumber: string
  readonly status: SerialNumberStatus
  readonly source: SerialNumberSource
  readonly requiresVerification: boolean
  readonly isVerified: boolean
  readonly version: number
}

export type StockLotListResult = InventoryPagedResult<StockLotRecord>
export type SerialNumberListResult = InventoryPagedResult<SerialNumberRecord>

const lotListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize',
  'productId', 'productVariantId', 'status', 'qualityStatus'
] as const

const serialListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize',
  'productId', 'productVariantId', 'lotId', 'status'
] as const

export function isStockLotListRequest(value: unknown): value is StockLotListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, lotListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'productId', isInventoryUuid) &&
    isInventoryOptional(value, 'productVariantId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_LOT_STATUSES)) &&
    isInventoryOptional(value, 'qualityStatus', (v) => isInventoryOneOf(v, STOCK_LOT_QUALITY_STATUSES)) &&
    (!Object.hasOwn(value, 'productVariantId') || Object.hasOwn(value, 'productId'))
}

export function isStockLotIdRequest(value: unknown): value is StockLotIdRequest {
  return isInventoryRecord(value) &&
    Object.keys(value).length === 4 &&
    isInventoryWarehouseScope(value) && isInventoryUuid(value.lotId)
}

export function isSerialNumberListRequest(value: unknown): value is SerialNumberListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, serialListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'productId', isInventoryUuid) &&
    isInventoryOptional(value, 'productVariantId', isInventoryUuid) &&
    isInventoryOptional(value, 'lotId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, SERIAL_NUMBER_STATUSES)) &&
    (!Object.hasOwn(value, 'productVariantId') || Object.hasOwn(value, 'productId'))
}

export function isSerialNumberIdRequest(value: unknown): value is SerialNumberIdRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 4 &&
    isInventoryWarehouseScope(value) && isInventoryUuid(value.serialNumberId)
}
