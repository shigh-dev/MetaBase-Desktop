import { Prisma } from '../../../../generated/prisma/client'
import type { StockCountRecord, StockCountLineRecord } from '../../../shared/contracts/stock-adjustments-counts'

export const countSelect = { id: true, tenantId: true, legalEntityId: true,
  branchId: true, warehouseId: true, storageLocationId: true,
  countCode: true, type: true, status: true, isBlindCount: true,
  freezeExpectedBalance: true, expectedLineCount: true,
  countedLineCount: true, varianceLineCount: true,
  sourceMovementWatermark: true, sourceLedgerHash: true,
  requiresApproval: true, approvalReference: true, version: true
} as const satisfies Prisma.StockCountSelect
export const countLineSelect = {
  id: true, stockCountId: true, tenantId: true, legalEntityId: true,
  branchId: true, warehouseId: true, storageLocationId: true, storageBinId: true,
  productId: true, productVariantId: true, unitId: true, lotId: true,
  serialNumberId: true, lineKey: true, lineNumber: true, status: true,
  quantityScale: true, expectedQuantityScaled: true,
  countedQuantityScaled: true, varianceQuantityScaled: true,
  baseQuantityScale: true, expectedBaseQuantityScaled: true,
  countedBaseQuantityScaled: true, varianceBaseQuantityScaled: true,
  countAttemptNumber: true, requiresReview: true, version: true
} as const satisfies Prisma.StockCountLineSelect
export type CountRow = Prisma.StockCountGetPayload<{ select: typeof countSelect }>
export type CountLineRow = Prisma.StockCountLineGetPayload<{ select: typeof countLineSelect }>

export function countToRecord(row: CountRow): StockCountRecord {
  return { id: row.id, tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, countCode: row.countCode,
    type: row.type, status: row.status, isBlindCount: row.isBlindCount,
    freezeExpectedBalance: row.freezeExpectedBalance,
    expectedLineCount: row.expectedLineCount, countedLineCount: row.countedLineCount,
    varianceLineCount: row.varianceLineCount,
    sourceMovementWatermark: row.sourceMovementWatermark,
    sourceLedgerHash: row.sourceLedgerHash,
    requiresApproval: row.requiresApproval, approvalReference: row.approvalReference,
    version: row.version }
}
export function countLineToRecord(row: CountLineRow, blind: boolean): StockCountLineRecord {
  return { id: row.id, stockCountId: row.stockCountId,
    tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, storageBinId: row.storageBinId,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, lotId: row.lotId, serialNumberId: row.serialNumberId,
    lineKey: row.lineKey, lineNumber: row.lineNumber, status: row.status,
    quantityScale: row.quantityScale,
    expectedQuantityScaled: blind ? null : row.expectedQuantityScaled?.toString() ?? null,
    countedQuantityScaled: row.countedQuantityScaled?.toString() ?? null,
    varianceQuantityScaled: blind ? null : row.varianceQuantityScaled?.toString() ?? null,
    baseQuantityScale: row.baseQuantityScale,
    expectedBaseQuantityScaled: blind ? null : row.expectedBaseQuantityScaled?.toString() ?? null,
    countedBaseQuantityScaled: row.countedBaseQuantityScaled?.toString() ?? null,
    varianceBaseQuantityScaled: blind ? null : row.varianceBaseQuantityScaled?.toString() ?? null,
    countAttemptNumber: row.countAttemptNumber, requiresReview: row.requiresReview,
    version: row.version }
}
