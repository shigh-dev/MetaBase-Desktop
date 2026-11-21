import {
  isInventoryPage, isInventoryRecord, hasExactInventoryKeys, isInventoryUuid
} from './inventory-validation'
import type { InventoryPagedResult } from './inventory-validation'

/** Read-only posted shipment selection for verified destination receipts. */
export const INVENTORY_TRANSFER_SHIPMENTS_METHOD = 'inventory.transfers.shipments' as const

export interface InventoryTransferShipmentListRequest {
  readonly transferId: string
  readonly page: number
  readonly pageSize: number
}

export function isInventoryTransferShipmentListRequest(
  value: unknown
): value is InventoryTransferShipmentListRequest {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['transferId', 'page', 'pageSize']) &&
    isInventoryUuid(value.transferId) && isInventoryPage(value)
}

export interface InventoryTransferShipmentRecord {
  readonly id: string
  readonly stockTransferId: string
  readonly stockTransferLineId: string
  readonly shipmentLineKey: string
  readonly status: 'POSTED' | 'IN_TRANSIT' | 'DELIVERED'
  readonly quantityScaled: string
  readonly receivedQuantityScaled: string
  readonly remainingQuantityScaled: string
  readonly quantityScale: number
  readonly postedAt: string | null
  readonly shippedAt: string | null
}

export type InventoryTransferShipmentListResult =
  InventoryPagedResult<InventoryTransferShipmentRecord>
