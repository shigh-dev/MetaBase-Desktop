import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft, StockMovementRecord } from '../../../shared/contracts/stock-movements'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { assertInventoryPostingEligibility } from './inventory.movements.eligibility'
import { verifyInventoryMovementSource } from './inventory.movements.sources'
import { movementToRecord } from './inventory.movements.data'
import { applyInventoryMovementProjection } from './inventory.balances.projection'

const MAX_SOURCE_BATCH = 50

function sameOriginal(existing: {
  tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
  storageLocationId: string | null; storageBinId: string | null;
  productId: string; productVariantId: string; unitId: string;
  lotId: string | null; serialNumberId: string | null;
  movementType: string; sourceType: string; sourceEventId: string;
  sourceDocumentId: string; sourceLineKey: string; movementIndex: number;
  quantityDeltaScaled: bigint; quantityScale: number;
  baseQuantityDeltaScaled: bigint; baseQuantityScale: number;
  conversionNumerator: bigint; conversionDenominator: bigint;
  sourceAggregateVersion: number | null; reversesMovementId: string | null;
  reversalReasonCode: string | null; reasonCode: string | null; description: string | null;
  occurredAt: Date; effectiveAt: Date
}, incoming: StockMovementDraft): boolean {
  return existing.tenantId === incoming.tenantId &&
    existing.legalEntityId === incoming.legalEntityId &&
    existing.branchId === incoming.branchId && existing.warehouseId === incoming.warehouseId &&
    existing.storageLocationId === (incoming.storageLocationId ?? null) &&
    existing.storageBinId === (incoming.storageBinId ?? null) &&
    existing.productId === incoming.productId &&
    existing.productVariantId === incoming.productVariantId && existing.unitId === incoming.unitId &&
    existing.lotId === (incoming.lotId ?? null) &&
    existing.serialNumberId === (incoming.serialNumberId ?? null) &&
    existing.movementType === incoming.movementType && existing.sourceType === incoming.sourceType &&
    existing.sourceEventId === incoming.sourceEventId &&
    existing.sourceDocumentId === incoming.sourceDocumentId &&
    existing.sourceLineKey === incoming.sourceLineKey &&
    existing.movementIndex === incoming.movementIndex &&
    existing.quantityDeltaScaled === BigInt(incoming.quantityDeltaScaled) &&
    existing.quantityScale === incoming.quantityScale &&
    existing.baseQuantityDeltaScaled === BigInt(incoming.baseQuantityDeltaScaled) &&
    existing.baseQuantityScale === incoming.baseQuantityScale &&
    existing.conversionNumerator === BigInt(incoming.conversionNumerator) &&
    existing.conversionDenominator === BigInt(incoming.conversionDenominator) &&
    existing.sourceAggregateVersion === (incoming.sourceAggregateVersion ?? null) &&
    existing.reversesMovementId === (incoming.reversesMovementId ?? null) &&
    existing.reversalReasonCode === (incoming.reversalReasonCode ?? null) &&
    existing.reasonCode === (incoming.reasonCode ?? null) &&
    existing.description === (incoming.description ?? null) &&
    existing.occurredAt.getTime() === Date.parse(incoming.occurredAt) &&
    existing.effectiveAt.getTime() === Date.parse(incoming.effectiveAt)
}


export async function postInventoryMovementsFromSource(
  context: RpcContext, drafts: readonly StockMovementDraft[]
): Promise<readonly StockMovementRecord[]> {
  if (drafts.length < 1 || drafts.length > MAX_SOURCE_BATCH ||
    drafts.some((item) => !isStockMovementDraft(item))) throw new RpcFault('INVALID_PAYLOAD')
  const first = drafts[0]
  if (drafts.some((item) => item.tenantId !== first.tenantId ||
    item.legalEntityId !== first.legalEntityId ||
    item.branchId !== first.branchId || item.warehouseId !== first.warehouseId)) {
    throw new RpcFault('INVALID_PAYLOAD')
  }
  const identities = new Set(drafts.map((item) =>
    JSON.stringify([item.sourceEventId, item.sourceLineKey, item.movementIndex])))
  if (identities.size !== drafts.length) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorizeInventoryOperation(
    context, INVENTORY_PERMISSIONS.MOVEMENTS_POST, first.legalEntityId, first.branchId
  )
  if (actor.tenantId !== first.tenantId) throw new RpcFault('ACCESS_DENIED')
  await authorizeInventoryOperation(
    context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, first.legalEntityId, first.branchId
  )
  const db = await connectDatabase()
  try {
    return await db.$transaction(async (tx) => {
      const results: StockMovementRecord[] = []
      for (const item of drafts) {
        const existing = await tx.stockMovement.findFirst({
          where: { tenantId: actor.tenantId, branchId: item.branchId,
            sourceEventId: item.sourceEventId, sourceLineKey: item.sourceLineKey,
            movementIndex: item.movementIndex }
        })
        if (existing) {
          if (!sameOriginal(existing, item)) throw new RpcFault('CONFLICT')
          results.push(movementToRecord(existing))
          continue
        }
        await verifyInventoryMovementSource(tx, item)
        await assertInventoryPostingEligibility(tx, item)
        const created = await tx.stockMovement.create({
          data: {
            tenantId: actor.tenantId, legalEntityId: item.legalEntityId,
            branchId: item.branchId, warehouseId: item.warehouseId,
            storageLocationId: item.storageLocationId ?? null,
            storageBinId: item.storageBinId ?? null,
            productId: item.productId, productVariantId: item.productVariantId,
            unitId: item.unitId, lotId: item.lotId ?? null,
            serialNumberId: item.serialNumberId ?? null,
            movementType: item.movementType, sourceType: item.sourceType,
            stockTransferId: item.sourceDocumentId,
            sourceEventId: item.sourceEventId, sourceDocumentId: item.sourceDocumentId,
            sourceLineKey: item.sourceLineKey, movementIndex: item.movementIndex,
            sourceAggregateVersion: item.sourceAggregateVersion ?? null,
            quantityDeltaScaled: BigInt(item.quantityDeltaScaled),
            quantityScale: item.quantityScale,
            baseQuantityDeltaScaled: BigInt(item.baseQuantityDeltaScaled),
            baseQuantityScale: item.baseQuantityScale,
            conversionNumerator: BigInt(item.conversionNumerator),
            conversionDenominator: BigInt(item.conversionDenominator),
            occurredAt: new Date(item.occurredAt), effectiveAt: new Date(item.effectiveAt),
            reversesMovementId: item.reversesMovementId ?? null,
            reversalReasonCode: item.reversalReasonCode ?? null,
            reasonCode: item.reasonCode ?? null, description: item.description ?? null,
            actorUserId: actor.userId, originDeviceId: actor.deviceId,
            originBranchId: item.branchId
          }
        })
        await applyInventoryMovementProjection(tx, item, created)
        results.push(movementToRecord(created))
      }
      return results
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    throw error
  }
}
