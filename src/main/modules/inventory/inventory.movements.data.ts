import { Prisma } from '../../../../generated/prisma/client'
import type { StockMovementRecord } from '../../../shared/contracts/stock-movements'

/** No cost, valuation, internal notes or cross-document data exposed by the read RPC. */
export const movementSelect = {
  id: true, eventId: true, tenantId: true, legalEntityId: true, branchId: true,
  warehouseId: true, storageLocationId: true, storageBinId: true,
  productId: true, productVariantId: true, unitId: true, lotId: true,
  serialNumberId: true, movementType: true, sourceType: true, sourceEventId: true,
  sourceDocumentId: true, sourceLineKey: true, movementIndex: true,
  quantityDeltaScaled: true, quantityScale: true, baseQuantityDeltaScaled: true,
  baseQuantityScale: true, conversionNumerator: true, conversionDenominator: true,
  reversesMovementId: true, reversalReasonCode: true,
  occurredAt: true, effectiveAt: true, postedAt: true
} as const satisfies Prisma.StockMovementSelect

export type MovementRow = Prisma.StockMovementGetPayload<{ select: typeof movementSelect }>

export function movementToRecord(row: MovementRow): StockMovementRecord {
  return {
    id: row.id, eventId: row.eventId, tenantId: row.tenantId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId,
    storageBinId: row.storageBinId,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, lotId: row.lotId, serialNumberId: row.serialNumberId,
    movementType: row.movementType, sourceType: row.sourceType,
    sourceEventId: row.sourceEventId, sourceDocumentId: row.sourceDocumentId,
    sourceLineKey: row.sourceLineKey, movementIndex: row.movementIndex,
    quantityDeltaScaled: row.quantityDeltaScaled.toString(),
    quantityScale: row.quantityScale,
    baseQuantityDeltaScaled: row.baseQuantityDeltaScaled.toString(),
    baseQuantityScale: row.baseQuantityScale,
    conversionNumerator: row.conversionNumerator.toString(),
    conversionDenominator: row.conversionDenominator.toString(),
    reversesMovementId: row.reversesMovementId,
    reversalReasonCode: row.reversalReasonCode,
    occurredAt: row.occurredAt.toISOString(),
    effectiveAt: row.effectiveAt.toISOString(),
    postedAt: row.postedAt.toISOString()
  }
}
