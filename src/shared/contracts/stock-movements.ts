
// src/shared/contracts/stock-movements.ts
import {
  convertInventoryQuantityExact,
  hasOnlyInventoryKeys,
  isInventoryCode,
  isInventoryEventKey,
  isInventoryInteger,
  isInventoryNullableText,
  isInventoryOneOf,
  isInventoryOptional,
  isInventoryPage,
  isInventoryRecord,
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryStockIdentity,
  isInventoryTimestamp,
  isInventoryText,
  isInventoryUuid,
  isInventoryVersion
} from './inventory-validation'
import type {
  InventoryPagedResult,
  InventoryStockIdentity,
  InventoryWarehouseScope
} from './inventory-validation'

export const STOCK_MOVEMENT_TYPES = [
  'OPENING',
  'PURCHASE_RECEIPT',
  'PURCHASE_RETURN_ISSUE',
  'SALES_ISSUE',
  'SALES_RETURN_RECEIPT',
  'TRANSFER_ISSUE',
  'TRANSFER_RECEIPT',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'COUNT_GAIN',
  'COUNT_LOSS',
  'MANUAL_RECEIPT',
  'MANUAL_ISSUE',
  'REVERSAL'
] as const

export type StockMovementType =
  (typeof STOCK_MOVEMENT_TYPES)[number]

export const STOCK_MOVEMENT_SOURCE_TYPES = [
  'OPENING',
  'PURCHASE_INVOICE',
  'PURCHASE_RETURN',
  'SALES_INVOICE',
  'SALES_RETURN',
  'GOODS_RECEIPT',
  'DELIVERY_NOTE',
  'STOCK_TRANSFER',
  'STOCK_ADJUSTMENT',
  'STOCK_COUNT',
  'MANUAL',
  'OTHER'
] as const

export type StockMovementSourceType =
  (typeof STOCK_MOVEMENT_SOURCE_TYPES)[number]

export const STOCK_MOVEMENT_METHODS = {
  LIST: 'inventory.movements.list',
  GET: 'inventory.movements.get'
} as const

export interface StockMovementListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly movementType?: StockMovementType
  readonly sourceType?: StockMovementSourceType
  readonly from?: string
  readonly through?: string
  readonly search?: string
  readonly direction?: 'IN' | 'OUT'
}

export interface StockMovementIdRequest {
  readonly movementId: string
}

export interface StockMovementDraft extends InventoryStockIdentity {
  readonly tenantId: string
  readonly movementType: StockMovementType
  readonly sourceType: StockMovementSourceType
  readonly sourceEventId: string
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly movementIndex: number
  readonly sourceAggregateVersion?: number | null
  readonly quantityDeltaScaled: string
  readonly quantityScale: number
  readonly baseQuantityDeltaScaled: string
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly occurredAt: string
  readonly effectiveAt: string
  readonly reversesMovementId?: string
  readonly reversalReasonCode?: string | null
  readonly reasonCode?: string | null
  readonly description?: string | null
}

export interface StockMovementRecord extends InventoryStockIdentity {
  readonly id: string
  readonly eventId: string
  readonly tenantId: string
  readonly movementType: StockMovementType
  readonly sourceType: StockMovementSourceType
  readonly sourceEventId: string
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly movementIndex: number
  readonly quantityDeltaScaled: string
  readonly quantityScale: number
  readonly baseQuantityDeltaScaled: string
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly reversesMovementId: string | null
  readonly reversalReasonCode: string | null
  readonly occurredAt: string
  readonly effectiveAt: string
  readonly postedAt: string
  readonly display?: {
    readonly productName: string
    readonly productCode: string
    readonly variantName: string | null
    readonly unitCode: string | null
    readonly unitName: string | null
  }
}

export type StockMovementListResult =
  InventoryPagedResult<StockMovementRecord>

const listKeys = [
  'legalEntityId',
  'branchId',
  'warehouseId',
  'page',
  'pageSize',
  'productId',
  'productVariantId',
  'movementType',
  'sourceType',
  'from',
  'through',
  'search',
  'direction'
] as const

export function isStockMovementListRequest(
  value: unknown
): value is StockMovementListRequest {
  if (
    !isInventoryRecord(value) ||
    !hasOnlyInventoryKeys(value, listKeys) ||
    !isInventoryPage(value) ||
    !isInventoryUuid(value.legalEntityId) ||
    !isInventoryUuid(value.branchId) ||
    !isInventoryUuid(value.warehouseId)
  ) {
    return false
  }

  if (
    !isInventoryOptional(value, 'productId', isInventoryUuid) ||
    !isInventoryOptional(value, 'productVariantId', isInventoryUuid) ||
    !isInventoryOptional(
      value,
      'movementType',
      v => isInventoryOneOf(v, STOCK_MOVEMENT_TYPES)
    ) ||
    !isInventoryOptional(
      value,
      'sourceType',
      v => isInventoryOneOf(v, STOCK_MOVEMENT_SOURCE_TYPES)
    ) ||
    !isInventoryOptional(value, 'from', isInventoryTimestamp) ||
    !isInventoryOptional(value, 'through', isInventoryTimestamp) ||
    !isInventoryOptional(
      value,
      'search',
      v => isInventoryText(v, 120)
    ) ||
    !isInventoryOptional(
      value,
      'direction',
      v => v === 'IN' || v === 'OUT'
    )
  ) {
    return false
  }

  return (
    (
      !Object.hasOwn(value, 'productVariantId') ||
      Object.hasOwn(value, 'productId')
    ) &&
    (
      !Object.hasOwn(value, 'from') ||
      !Object.hasOwn(value, 'through') ||
      Date.parse(value.from as string) <= Date.parse(value.through as string)
    )
  )
}

export function isStockMovementIdRequest(
  value: unknown
): value is StockMovementIdRequest {
  return (
    isInventoryRecord(value) &&
    Object.keys(value).length === 1 &&
    isInventoryUuid(value.movementId)
  )
}

const draftKeys = [
  'tenantId',
  'legalEntityId',
  'branchId',
  'warehouseId',
  'storageLocationId',
  'storageBinId',
  'productId',
  'productVariantId',
  'unitId',
  'lotId',
  'serialNumberId',
  'movementType',
  'sourceType',
  'sourceEventId',
  'sourceDocumentId',
  'sourceLineKey',
  'movementIndex',
  'sourceAggregateVersion',
  'quantityDeltaScaled',
  'quantityScale',
  'baseQuantityDeltaScaled',
  'baseQuantityScale',
  'conversionNumerator',
  'conversionDenominator',
  'occurredAt',
  'effectiveAt',
  'reversesMovementId',
  'reversalReasonCode',
  'reasonCode',
  'description'
] as const

const inwardTypes: readonly StockMovementType[] = [
  'OPENING',
  'PURCHASE_RECEIPT',
  'SALES_RETURN_RECEIPT',
  'TRANSFER_RECEIPT',
  'ADJUSTMENT_IN',
  'COUNT_GAIN',
  'MANUAL_RECEIPT'
]

const outwardTypes: readonly StockMovementType[] = [
  'PURCHASE_RETURN_ISSUE',
  'SALES_ISSUE',
  'TRANSFER_ISSUE',
  'ADJUSTMENT_OUT',
  'COUNT_LOSS',
  'MANUAL_ISSUE'
]

export function isStockMovementDraft(
  value: unknown
): value is StockMovementDraft {
  if (
    !isInventoryRecord(value) ||
    !hasOnlyInventoryKeys(value, draftKeys) ||
    !isInventoryStockIdentity(value) ||
    !isInventoryUuid(value.tenantId) ||
    !isInventoryOneOf(value.movementType, STOCK_MOVEMENT_TYPES) ||
    !isInventoryOneOf(value.sourceType, STOCK_MOVEMENT_SOURCE_TYPES) ||
    !isInventoryEventKey(value.sourceEventId) ||
    !isInventoryEventKey(value.sourceDocumentId) ||
    !isInventoryEventKey(value.sourceLineKey) ||
    !isInventoryInteger(value.movementIndex, 0, 2_147_483_647) ||
    !isInventorySignedInt64(value.quantityDeltaScaled) ||
    !isInventorySignedInt64(value.baseQuantityDeltaScaled) ||
    !isInventoryScale(value.quantityScale) ||
    !isInventoryScale(value.baseQuantityScale) ||
    !isInventoryTimestamp(value.occurredAt) ||
    !isInventoryTimestamp(value.effectiveAt) ||
    !isInventoryOptional(
      value,
      'sourceAggregateVersion',
      v => v === null || isInventoryVersion(v)
    ) ||
    !isInventoryOptional(
      value,
      'reasonCode',
      v => v === null || isInventoryCode(v)
    ) ||
    !isInventoryOptional(
      value,
      'description',
      v => isInventoryNullableText(v, 500)
    )
  ) {
    return false
  }

  const delta = BigInt(value.quantityDeltaScaled)
  const base = BigInt(value.baseQuantityDeltaScaled)

  if (delta === 0n || base === 0n || (delta > 0n) !== (base > 0n)) {
    return false
  }

  if (inwardTypes.includes(value.movementType) && delta < 0n) {
    return false
  }

  if (outwardTypes.includes(value.movementType) && delta > 0n) {
    return false
  }

  if (value.movementType === 'REVERSAL') {
    if (
      !isInventoryUuid(value.reversesMovementId) ||
      !isInventoryCode(value.reversalReasonCode)
    ) {
      return false
    }
  } else if (
    Object.hasOwn(value, 'reversesMovementId') ||
    Object.hasOwn(value, 'reversalReasonCode')
  ) {
    return false
  }

  const converted = convertInventoryQuantityExact({
    quantityScaled: value.quantityDeltaScaled,
    quantityScale: value.quantityScale,
    baseQuantityScale: value.baseQuantityScale,
    numerator: value.conversionNumerator as string,
    denominator: value.conversionDenominator as string
  })

  return converted !== null && converted === value.baseQuantityDeltaScaled
}

export function stockMovementSourceIdentity(
  command: StockMovementDraft
): string {
  if (!isStockMovementDraft(command)) {
    throw new TypeError('INVALID_STOCK_MOVEMENT')
  }

  return JSON.stringify([
    command.tenantId,
    command.branchId,
    command.sourceEventId,
    command.sourceLineKey,
    command.movementIndex
  ])
}


/** Candidate types for the simple weighted-average base-unit flow.
 * Individual source evidence must still be verified by the backend.
 */
export const WEIGHTED_AVERAGE_MOVEMENT_TYPES = [
  'OPENING', 'REVERSAL', 'PURCHASE_RECEIPT', 'SALES_ISSUE', 'SALES_RETURN_RECEIPT',
  'TRANSFER_ISSUE', 'TRANSFER_RECEIPT', 'COUNT_LOSS', 'PURCHASE_RETURN_ISSUE'
] as const satisfies readonly StockMovementType[]
