import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { adjustmentSelect } from './inventory.adjustments.data'
import type { AdjustmentRow } from './inventory.adjustments.data'
import { appendInventoryDocumentAudit } from './inventory.documents.audit'

/** StockAdjustment has NO detail-line table. Only accepted, immutable StockCountLine
 * variance may produce an adjustment. Never accept ad-hoc quantities from UI. */
export async function prepareCountVarianceAdjustment(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  count: { id: string; tenantId: string; legalEntityId: string; branchId: string;
    warehouseId: string; storageLocationId: string | null; status: string; version: number;
    countCode: string; approvalReference: string | null;
    expectedLineCount: number; varianceLineCount: number }
): Promise<AdjustmentRow | null> {
  if (count.tenantId !== actor.tenantId || count.status !== 'APPROVED' ||
    !count.approvalReference) throw new RpcFault('CONFLICT')
  const lines = await tx.stockCountLine.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: count.legalEntityId,
    branchId: count.branchId, warehouseId: count.warehouseId,
    stockCountId: count.id
  }, select: { id: true, varianceQuantityScaled: true, varianceBaseQuantityScaled: true,
    status: true }, take: 501 })
  if (lines.length > 500 || lines.some((row) => !['COUNTED', 'ACCEPTED'].includes(row.status) ||
    row.varianceQuantityScaled === null || row.varianceBaseQuantityScaled === null ||
    (row.varianceQuantityScaled === 0n) !== (row.varianceBaseQuantityScaled === 0n))) {
    throw new RpcFault('CONFLICT')
  }
  const varianceCount = lines.filter((row) => row.varianceQuantityScaled !== 0n).length
  if (lines.length !== count.expectedLineCount ||
    varianceCount !== count.varianceLineCount ||
    lines.some((line) => line.varianceQuantityScaled !== null &&
      line.varianceQuantityScaled !== 0n && line.status !== 'ACCEPTED')) {
    throw new RpcFault('CONFLICT')
  }
  if (varianceCount === 0) return null
  const prior = await tx.stockAdjustment.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: count.legalEntityId,
    branchId: count.branchId, warehouseId: count.warehouseId,
    stockCountId: count.id
  } })
  if (prior) throw new RpcFault('CONFLICT')
  const created = await tx.stockAdjustment.create({ data: {
    tenantId: actor.tenantId, legalEntityId: count.legalEntityId,
    branchId: count.branchId, warehouseId: count.warehouseId,
    storageLocationId: count.storageLocationId,
    stockCountId: count.id, adjustmentCode: `COUNT-${count.id}`,
    reason: 'COUNT_VARIANCE', status: 'PENDING_APPROVAL',
    requiresApproval: true, expectedMovementCount: varianceCount,
    postedMovementCount: 0, sourceDocumentType: 'STOCK_COUNT',
    sourceDocumentId: count.id, sourceEventId: `stock-count:${count.id}:variance`,
    idempotencyKey: `stock-count:${count.id}:variance`,
    requestedById: actor.userId, requestedAt: new Date(),
    createdById: actor.userId, originDeviceId: actor.deviceId
  }, select: adjustmentSelect })
  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId, branchId: count.branchId,
    actionCode: 'ADJUSTMENT_PREPARE', resourceType: 'STOCK_ADJUSTMENT',
    before: null, after: created,
    fields: ['status', 'reason', 'stockCountId', 'expectedMovementCount']
  })
  return created
}
