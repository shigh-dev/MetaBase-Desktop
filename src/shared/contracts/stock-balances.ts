import {
  hasOnlyInventoryKeys,
  isInventoryOneOf,
  isInventoryOptional,
  isInventoryPage,
  isInventoryRecord,
  isInventoryStockIdentity,
  isInventoryUuid,
  isInventoryWarehouseScope
} from './inventory-validation'
import type {
  InventoryPagedResult,
  InventoryStockIdentity,
  InventoryWarehouseScope
} from './inventory-validation'

export const STOCK_BALANCE_STATUSES = ['CURRENT', 'STALE', 'REBUILDING', 'FAILED'] as const
export type StockBalanceStatus = (typeof STOCK_BALANCE_STATUSES)[number]

export const STOCK_BALANCE_METHODS = {
  LIST: 'inventory.balances.list',
  GET: 'inventory.balances.get'
} as const

export interface StockBalanceListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly productId?: string
  readonly productVariantId?: string
  readonly storageLocationId?: string
  readonly storageBinId?: string
  readonly status?: StockBalanceStatus
}

export interface StockBalanceIdRequest {
  readonly balanceId: string
}

/** No public mutation contract: balances are projections derived from stock movements. */
export interface StockBalanceRecord extends Omit<InventoryStockIdentity, 'serialNumberId'> {
  readonly id: string
  readonly tenantId: string
  readonly balanceKey: string
  readonly status: StockBalanceStatus
  readonly quantityScale: number
  readonly onHandQuantityScaled: string
  readonly reservedQuantityScaled: string
  readonly availableQuantityScaled: string
  readonly quarantinedQuantityScaled: string
  readonly damagedQuantityScaled: string
  readonly inventoryValueMinor: string | null
  readonly valuationCurrencyCode: string | null
  readonly lastMovementId: string | null
  readonly lastMovementEventId: string | null
  readonly sourceEventWatermark: string | null
  readonly sourceMovementCount: string
  readonly projectionVersion: number
  readonly calculationVersion: number
  readonly calculatedAt: string | null
}

export type StockBalanceListResult = InventoryPagedResult<StockBalanceRecord>

const listKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize',
  'productId', 'productVariantId', 'storageLocationId', 'storageBinId', 'status'
] as const

export function isStockBalanceListRequest(value: unknown): value is StockBalanceListRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, listKeys) ||
    !isInventoryWarehouseScope(value) || !isInventoryPage(value)) return false
  return isInventoryOptional(value, 'productId', isInventoryUuid) &&
    isInventoryOptional(value, 'productVariantId', isInventoryUuid) &&
    isInventoryOptional(value, 'storageLocationId', isInventoryUuid) &&
    isInventoryOptional(value, 'storageBinId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_BALANCE_STATUSES)) &&
    (!Object.hasOwn(value, 'productVariantId') || Object.hasOwn(value, 'productId')) &&
    (!Object.hasOwn(value, 'storageBinId') || Object.hasOwn(value, 'storageLocationId'))
}

export function isStockBalanceIdRequest(value: unknown): value is StockBalanceIdRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 1 &&
    isInventoryUuid(value.balanceId)
}

/**
 * The unique DB constraint already scopes balanceKey to tenant/legalEntity/branch/warehouse.
 * Inside that scope the key covers all remaining balance dimensions with a collision-free
 * encoding (JSON string escapes and explicit nulls); no user-controlled free text.
 * Serial numbers are deliberately excluded: StockBalance does not have serialNumberId.
 */
export function deriveStockBalanceKey(
  identity: InventoryStockIdentity
): string {
  if (!isInventoryStockIdentity(identity)) throw new TypeError('INVALID_STOCK_IDENTITY')
  const dimensions = [
    identity.storageLocationId ?? null,
    identity.storageBinId ?? null,
    identity.productId,
    identity.productVariantId,
    identity.unitId,
    identity.lotId ?? null
  ]
  return `v1:${JSON.stringify(dimensions)}`
}
