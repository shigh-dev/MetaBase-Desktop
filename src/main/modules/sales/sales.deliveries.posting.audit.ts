// src\main\modules\sales\sales.deliveries.posting.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export async function appendSalesDeliveryStockAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, input: {
    legalEntityId: string; branchId: string; deliveryId: string;
    beforeVersion: number; afterVersion: number;
    movementIds: readonly string[]; sourceOrderId: string
  }
): Promise<void> {
  if (input.afterVersion !== input.beforeVersion + 1 ||
    input.movementIds.length < 1 || input.movementIds.length > 100) {
    throw new Error('INVALID_DELIVERY_STOCK_AUDIT')
  }
  const chainKey = `sales.deliveries.posting.v1:desktop:${actor.deviceId}`
  const originNodeKey = `desktop:${actor.deviceId}`
  const last = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = { status: 'APPROVED', version: input.beforeVersion,
    sourceOrderId: input.sourceOrderId }
  const afterSnapshot = { status: 'POSTED', version: input.afterVersion,
    sourceOrderId: input.sourceOrderId, stockMovementIds: [...input.movementIds] }
  const changedFieldsSnapshot = { names: ['status', 'version', 'postedAt',
    'lines', 'stockMovements'] }
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash: last?.eventHash ?? null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actionCode: 'SALES_DELIVERY_POST_STOCK', resourceId: input.deliveryId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot,
    changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: 'SALES_DELIVERY_POST_STOCK',
    resourceType: 'DELIVERY_NOTE', resourceId: input.deliveryId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: input.beforeVersion,
    resourceVersionAfter: input.afterVersion,
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: digest(beforeSnapshot),
    afterStateHash: digest(afterSnapshot), changeSetHash: digest(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.deliveries.stock.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash: last?.eventHash ?? null,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: true }, occurredAt
  }, select: { id: true } })
}
