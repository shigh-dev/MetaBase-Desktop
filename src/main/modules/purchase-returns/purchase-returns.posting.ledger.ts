// src\main\modules\purchase-returns\purchase-returns.posting.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { applyInventoryMovementProjection } from '../inventory/inventory.balances.projection'
import { assertPurchaseReturnStockIssueEligibility } from './purchase-returns.posting.eligibility'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>
type ReturnLine = ReturnDocument['lines'][number]

export async function postPurchaseReturnIssueLine(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  document: ReturnDocument, line: ReturnLine, at: Date
): Promise<string> {
  if (!line.warehouseId || line.status !== 'APPROVED' ||
    line.postedAt !== null || line.reversedAt !== null ||
    line.lotNumberSnapshot !== null || line.serialNumberSnapshot !== null ||
    line.expiryDateSnapshot !== null || !line.requiresStockMovement ||
    line.disposition !== 'RETURN_TO_SUPPLIER' ||
    line.returnedQuantityScaled <= 0n || line.returnedBaseQuantityScaled <= 0n) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const draft: StockMovementDraft = {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, warehouseId: line.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'PURCHASE_RETURN_ISSUE', sourceType: 'PURCHASE_RETURN',
    sourceEventId: document.id, sourceDocumentId: document.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: document.version + 1,
    quantityDeltaScaled: (0n - line.returnedQuantityScaled).toString(),
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: (0n - line.returnedBaseQuantityScaled).toString(),
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    occurredAt: at.toISOString(), effectiveAt: at.toISOString()
  }
  if (!isStockMovementDraft(draft)) throw new RpcFault('INVALID_REQUEST')
  const duplicate = await tx.stockMovement.count({ where: {
    tenantId: actor.tenantId, branchId: document.branchId,
    sourceEventId: document.id, sourceLineKey: line.lineKey, movementIndex: 0
  } })
  if (duplicate !== 0) throw new RpcFault('CONFLICT')
  await assertPurchaseReturnStockIssueEligibility(tx, draft)
  const inserted = await tx.stockMovement.create({ data: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, warehouseId: line.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'PURCHASE_RETURN_ISSUE', sourceType: 'PURCHASE_RETURN',
    purchaseReturnId: document.id, purchaseInvoiceId: document.originalPurchaseInvoiceId,
    sourceEventId: document.id, sourceDocumentId: document.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: document.version + 1,
    quantityDeltaScaled: 0n - line.returnedQuantityScaled,
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: 0n - line.returnedBaseQuantityScaled,
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator,
    occurredAt: at, effectiveAt: at, actorUserId: actor.userId,
    originDeviceId: actor.deviceId, originBranchId: document.branchId,
    reasonCode: line.reason
  }, select: { id: true, eventId: true, postedAt: true } })
  await applyInventoryMovementProjection(tx, draft, inserted)
  return inserted.id
}
