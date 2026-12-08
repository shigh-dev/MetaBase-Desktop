// src/main/modules/sales/sales.deliveries.posting.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { applyInventoryMovementProjection } from '../inventory/inventory.balances.projection'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesDeliveryIssueEligibility } from './sales.deliveries.posting.eligibility'

import { resolveSalesIssueCost } from './sales.deliveries.posting.cost'

type Note = Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>

export async function postSalesDeliveryIssueLine(
  tx: Prisma.TransactionClient, actor: SalesActor, note: Note,
  line: Note['lines'][number], now: Date, precheckedMovements = false
): Promise<string> {
  if (line.status !== 'APPROVED' || line.requestedQuantityScaled <= 0n ||
    line.requestedBaseQuantityScaled <= 0n ||
    line.pickedQuantityScaled !== line.requestedQuantityScaled ||
    line.packedQuantityScaled !== line.requestedQuantityScaled ||
    line.postedQuantityScaled !== 0n || line.postedBaseQuantityScaled !== 0n ||
    line.deliveredQuantityScaled !== 0n || line.rejectedQuantityScaled !== 0n ||
    line.damagedQuantityScaled !== 0n || line.returnedQuantityScaled !== 0n ||
    line.requiresLotTracking || line.requiresSerialTracking || line.requiresExpiryCheck ||
    line.lotId || line.serialNumberId || line.storageLocationId || line.storageBinId ||
    line.sourceStockMovementId || line.sourceStockMovementEventId ||
    line.condition !== 'GOOD' ||
    line.requiresQualityInspection && !line.qualityInspectionPassed) {
    throw new RpcFault('CONFLICT')
  }
  const draft: StockMovementDraft = {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, warehouseId: note.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'SALES_ISSUE', sourceType: 'DELIVERY_NOTE',
    sourceEventId: note.id, sourceDocumentId: note.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: note.version + 1,
    quantityDeltaScaled: (0n - line.requestedQuantityScaled).toString(),
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: (0n - line.requestedBaseQuantityScaled).toString(),
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    occurredAt: now.toISOString(), effectiveAt: now.toISOString()
  }
  if (!precheckedMovements) {
    const exists = await tx.stockMovement.findFirst({ where: {
      tenantId: actor.tenantId, branchId: note.branchId,
      sourceEventId: note.id, sourceLineKey: line.lineKey, movementIndex: 0
    }, select: { id: true } })
    if (exists) throw new RpcFault('CONFLICT')
  }
  await verifySalesDeliveryIssueEligibility(tx, draft)
  const cost = await resolveSalesIssueCost(tx, actor, draft)
  const inserted = await tx.stockMovement.create({ data: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, warehouseId: note.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'SALES_ISSUE', sourceType: 'DELIVERY_NOTE',
    sourceEventId: note.id, sourceDocumentId: note.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: note.version + 1,
    sourceDocumentNumber: note.deliveryCode,
    quantityDeltaScaled: 0n - line.requestedQuantityScaled,
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: 0n - line.requestedBaseQuantityScaled,
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator,
    ...cost,
    occurredAt: now, effectiveAt: now, postedAt: now, actorUserId: actor.userId,
    originDeviceId: actor.deviceId, originBranchId: note.branchId
  }, select: { id: true, eventId: true, postedAt: true } })
  await applyInventoryMovementProjection(tx, draft, inserted)
  const changed = await tx.deliveryNoteLine.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, deliveryNoteId: note.id,
    id: line.id, version: line.version, status: 'APPROVED'
  }, data: {
    status: 'POSTED', postedQuantityScaled: line.requestedQuantityScaled,
    postedBaseQuantityScaled: line.requestedBaseQuantityScaled,
    sourceStockMovementId: inserted.id,
    sourceStockMovementEventId: inserted.eventId,
    postedAt: now, postedById: actor.userId, updatedById: actor.userId,
    version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  return inserted.id
}
