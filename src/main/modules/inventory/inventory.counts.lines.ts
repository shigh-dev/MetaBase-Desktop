import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { assertInventoryInt64 } from './inventory.balances.projection'
import type { InventoryCountMeasureRequest,
  InventoryCountReviewRequest } from '../../../shared/contracts/inventory-count-workflow'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { appendInventoryDocumentAudit } from './inventory.documents.audit'
import { countSelect, countLineSelect, countToRecord } from './inventory.counts.data'

interface MutableCount {
  readonly id: string; readonly tenantId: string
  readonly legalEntityId: string; readonly branchId: string
  readonly warehouseId: string; readonly version: number
  readonly status: string; readonly allowRecount: boolean
  readonly assignedToUserId: string | null
}

async function bumpCount(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  count: MutableCount
) {
  const lines = await tx.stockCountLine.findMany({ where: {
    tenantId: actor.tenantId, stockCountId: count.id
  }, select: { status: true, varianceQuantityScaled: true }, take: 201 })
  if (lines.length > 200) throw new RpcFault('CONFLICT')
  const countedLineCount = lines.filter((r) => r.status !== 'PENDING').length
  const varianceLineCount = lines.filter((r) => r.varianceQuantityScaled !== null &&
    r.varianceQuantityScaled !== 0n).length
  const result = await tx.stockCount.updateMany({ where: {
    tenantId: actor.tenantId, id: count.id, version: count.version,
    status: 'IN_PROGRESS'
  }, data: { countedLineCount, varianceLineCount,
    version: { increment: 1 }, updatedById: actor.userId } })
  if (result.count !== 1) throw new RpcFault('CONFLICT')
  const next = await tx.stockCount.findFirst({ where: { tenantId: actor.tenantId,
    id: count.id }, select: countSelect })
  if (!next) throw new RpcFault('CONFLICT')
  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId, branchId: count.branchId,
    actionCode: 'COUNT_PROGRESS', resourceType: 'STOCK_COUNT',
    before: { id: count.id, version: count.version, status: count.status },
    after: next, fields: ['countedLineCount', 'varianceLineCount', 'version']
  })
  return countToRecord(next)
}

export async function measureInventoryCountLine(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  count: MutableCount, request: InventoryCountMeasureRequest
) {
  if (count.status !== 'IN_PROGRESS' || count.tenantId !== actor.tenantId ||
    (count.assignedToUserId && count.assignedToUserId !== actor.userId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const m = request.measurement
  const line = await tx.stockCountLine.findFirst({ where: {
    tenantId: actor.tenantId, stockCountId: count.id, id: m.lineId,
    version: m.version, legalEntityId: count.legalEntityId,
    branchId: count.branchId, warehouseId: count.warehouseId
  } })
  if (!line || line.status === 'POSTED' ||
    (!count.allowRecount && line.countAttemptNumber > 0) ||
    !['PENDING', 'COUNTED', 'REVIEW_REQUIRED', 'REJECTED'].includes(line.status) ||
    m.quantityScale !== line.quantityScale ||
    line.quantityScale !== line.baseQuantityScale ||
    m.countAttemptNumber !== line.countAttemptNumber + 1 ||
    line.expectedQuantityScaled === null || line.expectedBaseQuantityScaled === null ||
    line.expectedQuantityScaled !== line.expectedBaseQuantityScaled ||
    line.serialNumberId !== null) throw new RpcFault('CONFLICT')
  const counted = BigInt(m.countedQuantityScaled)
  const variance = assertInventoryInt64(counted - line.expectedQuantityScaled)
  const status = variance === 0n ? 'COUNTED' : 'REVIEW_REQUIRED'
  const now = new Date()
  const update = await tx.stockCountLine.updateMany({ where: {
    tenantId: actor.tenantId, id: line.id, stockCountId: count.id,
    version: m.version, status: line.status
  }, data: {
    countedQuantityScaled: counted, countedBaseQuantityScaled: counted,
    varianceQuantityScaled: variance, varianceBaseQuantityScaled: variance,
    status, requiresReview: variance !== 0n, countAttemptNumber: m.countAttemptNumber,
    countedById: actor.userId, firstCountedAt: line.firstCountedAt ?? now,
    lastCountedAt: now, reviewedById: null, reviewedAt: null,
    version: { increment: 1 }, updatedById: actor.userId
  } })
  if (update.count !== 1) throw new RpcFault('CONFLICT')
  const after = await tx.stockCountLine.findFirst({ where: {
    tenantId: actor.tenantId, id: line.id }, select: countLineSelect })
  if (!after) throw new RpcFault('CONFLICT')
  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId, branchId: count.branchId,
    actionCode: 'COUNT_LINE_MEASURE', resourceType: 'STOCK_COUNT_LINE',
    before: { id: line.id, version: line.version, status: line.status },
    after, fields: ['status', 'countedQuantityScaled', 'varianceQuantityScaled', 'countAttemptNumber']
  })
  return bumpCount(tx, actor, count)
}

export async function reviewInventoryCountLine(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  count: MutableCount, request: InventoryCountReviewRequest
) {
  if (count.status !== 'IN_PROGRESS' || count.tenantId !== actor.tenantId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const line = await tx.stockCountLine.findFirst({ where: {
    tenantId: actor.tenantId, id: request.lineId, stockCountId: count.id,
    version: request.lineVersion, legalEntityId: count.legalEntityId,
    branchId: count.branchId, warehouseId: count.warehouseId,
    status: 'REVIEW_REQUIRED'
  } })
  if (!line || line.countedById === actor.userId ||
    line.varianceQuantityScaled === null || line.varianceQuantityScaled === 0n) {
    throw new RpcFault('CONFLICT')
  }
  const status = request.accept ? 'ACCEPTED' : 'REJECTED'
  const now = new Date()
  const result = await tx.stockCountLine.updateMany({ where: {
    tenantId: actor.tenantId, id: line.id, version: line.version,
    stockCountId: count.id, status: 'REVIEW_REQUIRED'
  }, data: { status, requiresReview: !request.accept, reasonCode: request.reasonCode,
    varianceReasonCode: request.reasonCode, reviewedById: actor.userId,
    reviewedAt: now, approvedById: request.accept ? actor.userId : null,
    approvedAt: request.accept ? now : null,
    version: { increment: 1 }, updatedById: actor.userId } })
  if (result.count !== 1) throw new RpcFault('CONFLICT')
  const after = await tx.stockCountLine.findFirst({ where: {
    tenantId: actor.tenantId, id: line.id }, select: countLineSelect })
  if (!after) throw new RpcFault('CONFLICT')
  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId, branchId: count.branchId,
    actionCode: 'COUNT_LINE_REVIEW', resourceType: 'STOCK_COUNT_LINE',
    before: { id: line.id, version: line.version, status: line.status },
    after, fields: ['status', 'requiresReview', 'varianceReasonCode', 'reviewedById']
  })
  return bumpCount(tx, actor, count)
}
