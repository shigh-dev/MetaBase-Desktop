import {
  convertInventoryQuantityExact,
  hasOnlyInventoryKeys,
  isInventoryCode,
  isInventoryEventKey,
  isInventoryOneOf,
  isInventoryOptional,
  isInventoryPage,
  isInventoryPositiveInt64,
  isInventoryRecord,
  isInventoryScale,
  isInventoryStockIdentity,
  isInventoryUuid,
  isInventoryWarehouseScope
} from './inventory-validation'
import type {
  InventoryPagedResult,
  InventoryStockIdentity,
  InventoryWarehouseScope
} from './inventory-validation'

export const STOCK_RESERVATION_STATUSES = [
  'PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED', 'FULFILLED',
  'RELEASED', 'EXPIRED', 'CANCELLED'
] as const
export type StockReservationStatus = (typeof STOCK_RESERVATION_STATUSES)[number]

export const STOCK_RESERVATION_SOURCE_TYPES = [
  'SALES_ORDER', 'SALES_INVOICE', 'POS', 'STOCK_TRANSFER', 'MANUAL', 'OTHER'
] as const
export type StockReservationSourceType = (typeof STOCK_RESERVATION_SOURCE_TYPES)[number]

export const STOCK_ALLOCATION_TYPES = [
  'RESERVATION', 'SALE', 'TRANSFER', 'RETURN', 'ADJUSTMENT', 'MANUAL'
] as const
export type StockAllocationType = (typeof STOCK_ALLOCATION_TYPES)[number]

export const STOCK_ALLOCATION_STATUSES = [
  'PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED',
  'FULFILLED', 'RELEASED', 'CANCELLED', 'EXPIRED'
] as const
export type StockAllocationStatus = (typeof STOCK_ALLOCATION_STATUSES)[number]

export const STOCK_ALLOCATION_STRATEGIES = [
  'FIFO', 'FEFO', 'SPECIFIC_LOT', 'SPECIFIC_SERIAL', 'MANUAL'
] as const
export type StockAllocationStrategy = (typeof STOCK_ALLOCATION_STRATEGIES)[number]

export const STOCK_ALLOCATION_SOURCE_TYPES = [
  'SALES_INVOICE_LINE', 'STOCK_TRANSFER_LINE', 'STOCK_MOVEMENT',
  'SALES_ORDER_LINE', 'MANUAL', 'OTHER'
] as const
export type StockAllocationSourceType = (typeof STOCK_ALLOCATION_SOURCE_TYPES)[number]

export const STOCK_RESERVATION_METHODS = {
  LIST: 'inventory.reservations.list',
  GET: 'inventory.reservations.get',
  ALLOCATION_LIST: 'inventory.allocations.list'
} as const

export interface StockReservationListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly status?: StockReservationStatus
  readonly sourceType?: StockReservationSourceType
}

export interface StockReservationIdRequest {
  readonly reservationId: string
}

/** Backend-only source document instruction. Requires source authorization and uniqueness checks. */
export interface StockReservationSourceCommand extends InventoryStockIdentity {
  readonly tenantId: string
  readonly reservationKey: string
  readonly sourceType: StockReservationSourceType
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly sourceEventId: string
  readonly quantityScale: number
  readonly reservedQuantityScaled: string
  readonly baseQuantityScale: number
  readonly baseReservedQuantityScaled: string
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly allowPartialFulfillment: boolean
  readonly isHardReservation: boolean
}

export interface StockReservationRecord extends InventoryStockIdentity {
  readonly id: string
  readonly tenantId: string
  readonly reservationKey: string
  readonly sourceType: StockReservationSourceType
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly status: StockReservationStatus
  readonly quantityScale: number
  readonly reservedQuantityScaled: string
  readonly fulfilledQuantityScaled: string
  readonly releasedQuantityScaled: string
  readonly baseQuantityScale: number
  readonly baseReservedQuantityScaled: string
  readonly allowPartialFulfillment: boolean
  readonly isHardReservation: boolean
  readonly version: number
}

export interface StockAllocationListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly status?: StockAllocationStatus
}

export interface StockAllocationRecord extends InventoryStockIdentity {
  readonly id: string
  readonly tenantId: string
  readonly allocationKey: string
  readonly allocationType: StockAllocationType
  readonly sourceType: StockAllocationSourceType
  readonly strategy: StockAllocationStrategy
  readonly status: StockAllocationStatus
  readonly quantityScaled: string
  readonly fulfilledQuantityScaled: string
  readonly releasedQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScaled: string
  readonly baseFulfilledQuantityScaled: string
  readonly baseReleasedQuantityScaled: string
  readonly baseQuantityScale: number
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly version: number
}

export type StockReservationListResult = InventoryPagedResult<StockReservationRecord>
export type StockAllocationListResult = InventoryPagedResult<StockAllocationRecord>

const reservationListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize',
  'productId', 'productVariantId', 'status', 'sourceType'
] as const
const allocationListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize',
  'productId', 'productVariantId', 'status'
] as const

export function isStockReservationListRequest(value: unknown): value is StockReservationListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, reservationListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'productId', isInventoryUuid) &&
    isInventoryOptional(value, 'productVariantId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_RESERVATION_STATUSES)) &&
    isInventoryOptional(value, 'sourceType', (v) => isInventoryOneOf(v, STOCK_RESERVATION_SOURCE_TYPES)) &&
    (!Object.hasOwn(value, 'productVariantId') || Object.hasOwn(value, 'productId'))
}

export function isStockReservationIdRequest(value: unknown): value is StockReservationIdRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 1 &&
    isInventoryUuid(value.reservationId)
}

export function isStockAllocationListRequest(value: unknown): value is StockAllocationListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, allocationListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'productId', isInventoryUuid) &&
    isInventoryOptional(value, 'productVariantId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_ALLOCATION_STATUSES)) &&
    (!Object.hasOwn(value, 'productVariantId') || Object.hasOwn(value, 'productId'))
}

const commandKeys = [
  'tenantId', 'legalEntityId', 'branchId', 'warehouseId',
  'storageLocationId', 'storageBinId', 'productId', 'productVariantId',
  'unitId', 'lotId', 'serialNumberId', 'reservationKey', 'sourceType',
  'sourceDocumentId', 'sourceLineKey', 'sourceEventId', 'quantityScale',
  'reservedQuantityScaled', 'baseQuantityScale', 'baseReservedQuantityScaled',
  'conversionNumerator', 'conversionDenominator',
  'allowPartialFulfillment', 'isHardReservation'
] as const

export function isStockReservationSourceCommand(value: unknown): value is StockReservationSourceCommand {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, commandKeys) ||
    !isInventoryStockIdentity(value) || !isInventoryUuid(value.tenantId) ||
    !isInventoryCode(value.reservationKey) ||
    !isInventoryOneOf(value.sourceType, STOCK_RESERVATION_SOURCE_TYPES) ||
    !isInventoryEventKey(value.sourceDocumentId) ||
    !isInventoryEventKey(value.sourceLineKey) ||
    !isInventoryEventKey(value.sourceEventId) ||
    !isInventoryScale(value.quantityScale) || !isInventoryScale(value.baseQuantityScale) ||
    !isInventoryPositiveInt64(value.reservedQuantityScaled) ||
    !isInventoryPositiveInt64(value.baseReservedQuantityScaled) ||
    typeof value.allowPartialFulfillment !== 'boolean' ||
    typeof value.isHardReservation !== 'boolean') return false
  return convertInventoryQuantityExact({
    quantityScaled: value.reservedQuantityScaled,
    quantityScale: value.quantityScale,
    baseQuantityScale: value.baseQuantityScale,
    numerator: value.conversionNumerator as string,
    denominator: value.conversionDenominator as string
  }) === value.baseReservedQuantityScaled
}

/** Remaining reservation units at its stored scale, without rounding or silent clamping. */
export function remainingStockReservationQuantity(
  reserved: string, fulfilled: string, released: string
): string | null {
  if (!isInventoryPositiveInt64(reserved) ||
    !isInventoryPositiveInt64OrZero(fulfilled) ||
    !isInventoryPositiveInt64OrZero(released)) return null
  const remaining = BigInt(reserved) - BigInt(fulfilled) - BigInt(released)
  return remaining < 0n ? null : remaining.toString()
}

function isInventoryPositiveInt64OrZero(value: unknown): value is string {
  return value === '0' || isInventoryPositiveInt64(value)
}
