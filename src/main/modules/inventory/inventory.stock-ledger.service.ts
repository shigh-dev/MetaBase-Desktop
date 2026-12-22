// src/main/modules/inventory/inventory.stock-ledger.service.ts
import type { Prisma, StockMovement } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isStockMovementDraft, type StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { applyInventoryMovementProjection } from './inventory.balances.projection'

/** All movement writers use the same immutable identity, signed quantities and projection.
 * Source-specific document checks and permissions remain the responsibility of the caller.
 * This function must be called inside the source document's transaction.
 */
export function assertLedgerMovementMatches(row: StockMovement, draft: StockMovementDraft): void {
  if (row.tenantId !== draft.tenantId || row.legalEntityId !== draft.legalEntityId ||
    row.branchId !== draft.branchId || row.warehouseId !== draft.warehouseId ||
    row.storageLocationId !== (draft.storageLocationId ?? null) ||
    row.storageBinId !== (draft.storageBinId ?? null) ||
    row.productId !== draft.productId || row.productVariantId !== draft.productVariantId ||
    row.unitId !== draft.unitId || row.lotId !== (draft.lotId ?? null) ||
    row.serialNumberId !== (draft.serialNumberId ?? null) ||
    row.movementType !== draft.movementType || row.sourceType !== draft.sourceType ||
    row.sourceDocumentId !== draft.sourceDocumentId || row.sourceEventId !== draft.sourceEventId ||
    row.sourceLineKey !== draft.sourceLineKey || row.movementIndex !== draft.movementIndex ||
    row.sourceAggregateVersion !== (draft.sourceAggregateVersion ?? null) ||
    row.quantityDeltaScaled !== BigInt(draft.quantityDeltaScaled) || row.quantityScale !== draft.quantityScale ||
    row.baseQuantityDeltaScaled !== BigInt(draft.baseQuantityDeltaScaled) || row.baseQuantityScale !== draft.baseQuantityScale ||
    row.conversionNumerator !== BigInt(draft.conversionNumerator) ||
    row.conversionDenominator !== BigInt(draft.conversionDenominator) ||
    row.reversesMovementId !== (draft.reversesMovementId ?? null) ||
    row.reversalReasonCode !== (draft.reversalReasonCode ?? null) ||
    (draft.reasonCode !== undefined && row.reasonCode !== draft.reasonCode) ||
    (draft.description !== undefined && row.description !== draft.description) ||
    row.occurredAt.getTime() !== Date.parse(draft.occurredAt) ||
    row.effectiveAt.getTime() !== Date.parse(draft.effectiveAt)) {
    throw new RpcFault('CONFLICT')
  }
}

export async function appendStockLedgerMovement<T = undefined>(
  tx: Prisma.TransactionClient, draft: StockMovementDraft,
  data: Prisma.StockMovementUncheckedCreateInput,
  beforeProjection?: (movement: StockMovement) => Promise<T>
): Promise<{ movement: StockMovement; evidence: T | undefined }> {
  if (!isStockMovementDraft(draft)) throw new RpcFault('INVALID_REQUEST')
  // The unique source key in the database rejects duplicate writes, including concurrent
  // calls. Idempotent document APIs check the existing movement before reaching this function.
  const movement = await tx.stockMovement.create({ data })
  assertLedgerMovementMatches(movement, draft)
  const evidence = beforeProjection ? await beforeProjection(movement) : undefined
  await applyInventoryMovementProjection(tx, draft, movement)
  return { movement, evidence }
}
