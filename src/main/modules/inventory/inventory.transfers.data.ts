import { Prisma } from '../../../../generated/prisma/client'
import type { InventoryTransferRecord, InventoryTransferLineRecord } from '../../../shared/contracts/inventory-transfers'

export const transferSelect = {
  id: true, tenantId: true, legalEntityId: true,
  fromBranchId: true, fromWarehouseId: true, toBranchId: true, toWarehouseId: true,
  transferCode: true, description: true, type: true, status: true, version: true,
  expectedLineCount: true, approvedLineCount: true, shippedLineCount: true,
  receivedLineCount: true, shipmentCount: true, receiptCount: true,
  approvalReference: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.StockTransferSelect
export const transferLineSelect = {
  id: true, tenantId: true, legalEntityId: true, stockTransferId: true,
  lineKey: true, lineNumber: true, productId: true, productVariantId: true,
  unitId: true, unitOwnerKey: true, status: true, version: true, quantityScale: true,
  baseQuantityScale: true, requestedQuantityScaled: true,
  requestedBaseQuantityScaled: true, approvedQuantityScaled: true,
  approvedBaseQuantityScaled: true, shippedQuantityScaled: true,
  receivedQuantityScaled: true, shippedBaseQuantityScaled: true,
  receivedBaseQuantityScaled: true, conversionNumerator: true,
  conversionDenominator: true, sourceLotId: true,
  requiresLotTracking: true, requiresSerialTracking: true,
  productNameSnapshot: true, unitCodeSnapshot: true
} as const satisfies Prisma.StockTransferLineSelect
export type TransferRow = Prisma.StockTransferGetPayload<{ select: typeof transferSelect }>
export type TransferLineRow = Prisma.StockTransferLineGetPayload<{ select: typeof transferLineSelect }>

export function transferToRecord(row: TransferRow): InventoryTransferRecord {
  return {
    id: row.id, legalEntityId: row.legalEntityId, fromBranchId: row.fromBranchId,
    fromWarehouseId: row.fromWarehouseId, toBranchId: row.toBranchId,
    toWarehouseId: row.toWarehouseId, transferCode: row.transferCode,
    type: row.type, status: row.status, version: row.version,
    expectedLineCount: row.expectedLineCount, approvedLineCount: row.approvedLineCount,
    shippedLineCount: row.shippedLineCount, receivedLineCount: row.receivedLineCount,
    shipmentCount: row.shipmentCount, receiptCount: row.receiptCount,
    approvalReference: row.approvalReference,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}
export function transferLineToRecord(row: TransferLineRow): InventoryTransferLineRecord {
  return { id: row.id, lineKey: row.lineKey, lineNumber: row.lineNumber,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, status: row.status, version: row.version,
    quantityScale: row.quantityScale, baseQuantityScale: row.baseQuantityScale,
    requestedQuantityScaled: row.requestedQuantityScaled.toString(),
    requestedBaseQuantityScaled: row.requestedBaseQuantityScaled.toString(),
    approvedQuantityScaled: row.approvedQuantityScaled?.toString() ?? null,
    shippedQuantityScaled: row.shippedQuantityScaled.toString(),
    receivedQuantityScaled: row.receivedQuantityScaled.toString(),
    sourceLotId: row.sourceLotId }
}
