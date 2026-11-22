// src\main\modules\sales\sales.deliveries.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export async function appendSalesDeliveryDraftAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, input: {
    legalEntityId: string; branchId: string; deliveryId: string; orderId: string;
    lineCount: number; linesDigest: string
  }
): Promise<void> {
  const chainKey = `sales.deliveries.draft.v1:desktop:${actor.deviceId}`
  const originNodeKey = `desktop:${actor.deviceId}`
  const last = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n || input.lineCount < 1 ||
    input.lineCount > 100 || !/^[a-f0-9]{64}$/.test(input.linesDigest)) {
    throw new Error('INVALID_DELIVERY_AUDIT')
  }
  const occurredAt = new Date()
  const eventId = randomUUID()
  const afterSnapshot = { status: 'DRAFT', version: 1,
    orderId: input.orderId, lineCount: input.lineCount, linesDigest: input.linesDigest }
  const changedFieldsSnapshot = { names: ['status', 'lines', 'version'] }
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash: last?.eventHash ?? null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actionCode: 'SALES_DELIVERY_CREATE_DRAFT', resourceId: input.deliveryId,
    occurredAt: occurredAt.toISOString(), afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: 'SALES_DELIVERY_CREATE_DRAFT',
    resourceType: 'DELIVERY_NOTE', resourceId: input.deliveryId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: null, resourceVersionAfter: 1,
    beforeSnapshot: Prisma.DbNull, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: null,
    afterStateHash: digest(afterSnapshot), changeSetHash: digest(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.deliveries.draft.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash: last?.eventHash ?? null,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, stockPosting: false, financialPosting: false }, occurredAt
  }, select: { id: true } })
}
