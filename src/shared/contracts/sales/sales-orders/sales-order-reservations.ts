// src\shared\contracts\sales\sales-orders\sales-order-reservations.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope,
  isInventoryRecord, isInventoryUuid } from '../../inventory-validation'

export const SALES_ORDER_RESERVATION_METHODS = {
  READINESS: 'sales.orders.reservations.readiness'
} as const

export interface SalesOrderReservationReadinessRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
}

export type SalesReservationBlocker =
  | 'ORDER_NOT_CONFIRMED' | 'APPROVAL_NOT_APPLIED'
  | 'TAX_OR_CREDIT_PENDING' | 'WAREHOUSE_UNAVAILABLE'
  | 'WAREHOUSE_REQUIRES_LOCATIONS' | 'TRACKING_NOT_SUPPORTED'
  | 'INVALID_LINE_QUANTITY' | 'NON_STOCK_LINE'
  | 'BALANCE_MISSING_OR_STALE' | 'BALANCE_LEDGER_MISMATCH'
  | 'BALANCE_RESERVATION_MISMATCH' | 'INSUFFICIENT_AVAILABLE_STOCK'
  | 'RESERVATION_SOURCE_MISMATCH' | 'ALLOCATION_SOURCE_MISMATCH'
  | 'RESERVATION_EXCEEDS_ORDER' | 'UNSUPPORTED_FULFILLMENT_POLICY'

export interface SalesOrderReservationLineReadiness {
  readonly lineId: string
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly currencyCode: string
  readonly quantityScale: number
  readonly requestedQuantityScaled: string
  readonly alreadyReservedQuantityScaled: string
  readonly alreadyAllocatedQuantityScaled: string
  readonly stillNeededQuantityScaled: string
  readonly availableQuantityScaled: string | null
  readonly ready: boolean
  readonly blockers: readonly SalesReservationBlocker[]
}

export interface SalesOrderReservationReadiness {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly orderVersion: number
  readonly orderStatus: string
  readonly warehouseId: string | null
  readonly isPreviewOnly: true
  readonly canReserveNow: false
  readonly lines: readonly SalesOrderReservationLineReadiness[]
  readonly blockers: readonly SalesReservationBlocker[]
}

export function isSalesOrderReservationReadinessRequest(
  value: unknown
): value is SalesOrderReservationReadinessRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'orderId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId)
}
