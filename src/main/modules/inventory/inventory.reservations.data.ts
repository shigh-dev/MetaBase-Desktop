import { Prisma } from '../../../../generated/prisma/client'
import type { StockReservationRecord, StockAllocationRecord } from '../../../shared/contracts/stock-reservations'

export const reservationSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true, warehouseId: true,
  storageLocationId: true, storageBinId: true, productId: true, productVariantId: true,
  unitId: true, lotId: true, serialNumberId: true, reservationKey: true,
  sourceType: true, sourceDocumentId: true, sourceLineKey: true, status: true,
  quantityScale: true, reservedQuantityScaled: true, fulfilledQuantityScaled: true,
  releasedQuantityScaled: true, baseQuantityScale: true, baseReservedQuantityScaled: true,
  allowPartialFulfillment: true, isHardReservation: true, version: true
} as const satisfies Prisma.StockReservationSelect
export const allocationSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true, warehouseId: true,
  storageLocationId: true, storageBinId: true, productId: true, productVariantId: true,
  unitId: true, lotId: true, serialNumberId: true, allocationKey: true,
  allocationType: true, sourceType: true, strategy: true, status: true,
  quantityScaled: true, fulfilledQuantityScaled: true, releasedQuantityScaled: true,
  quantityScale: true, baseQuantityScaled: true, baseFulfilledQuantityScaled: true,
  baseReleasedQuantityScaled: true, baseQuantityScale: true,
  sourceDocumentId: true, sourceLineKey: true, version: true
} as const satisfies Prisma.StockAllocationSelect

export type ReservationRow = Prisma.StockReservationGetPayload<{ select: typeof reservationSelect }>
export type AllocationRow = Prisma.StockAllocationGetPayload<{ select: typeof allocationSelect }>

export function reservationToRecord(row: ReservationRow): StockReservationRecord {
  return {
    id: row.id, tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, storageBinId: row.storageBinId,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, lotId: row.lotId, serialNumberId: row.serialNumberId,
    reservationKey: row.reservationKey, sourceType: row.sourceType,
    sourceDocumentId: row.sourceDocumentId, sourceLineKey: row.sourceLineKey,
    status: row.status, quantityScale: row.quantityScale,
    reservedQuantityScaled: row.reservedQuantityScaled.toString(),
    fulfilledQuantityScaled: row.fulfilledQuantityScaled.toString(),
    releasedQuantityScaled: row.releasedQuantityScaled.toString(),
    baseQuantityScale: row.baseQuantityScale,
    baseReservedQuantityScaled: row.baseReservedQuantityScaled.toString(),
    allowPartialFulfillment: row.allowPartialFulfillment,
    isHardReservation: row.isHardReservation, version: row.version
  }
}
export function allocationToRecord(row: AllocationRow): StockAllocationRecord {
  return {
    id: row.id, tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, storageBinId: row.storageBinId,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, lotId: row.lotId, serialNumberId: row.serialNumberId,
    allocationKey: row.allocationKey, allocationType: row.allocationType,
    sourceType: row.sourceType, strategy: row.strategy, status: row.status,
    quantityScaled: row.quantityScaled.toString(),
    fulfilledQuantityScaled: row.fulfilledQuantityScaled.toString(),
    releasedQuantityScaled: row.releasedQuantityScaled.toString(),
    quantityScale: row.quantityScale,
    baseQuantityScaled: row.baseQuantityScaled.toString(),
    baseFulfilledQuantityScaled: row.baseFulfilledQuantityScaled.toString(),
    baseReleasedQuantityScaled: row.baseReleasedQuantityScaled.toString(),
    baseQuantityScale: row.baseQuantityScale,
    sourceDocumentId: row.sourceDocumentId, sourceLineKey: row.sourceLineKey,
    version: row.version
  }
}
