// src/main/modules/catalog/catalog.categories.audit.ts

import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { CatalogActor } from './catalog.permissions'

type Snapshot = { id: string; code: string; status: string; version: number; isFeatured: boolean }

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function snapshot(row: Snapshot) {
  return { code: row.code, status: row.status, version: row.version, isFeatured: row.isFeatured }
}

export async function appendCategoryAudit(
  tx: Prisma.TransactionClient,
  actor: CatalogActor,
  action: 'UPDATE' | 'STATUS' | 'DELETE',
  before: Snapshot,
  after: Snapshot | null,
  deletedProductIds: readonly string[] = []
): Promise<void> {
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `catalog.categories.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('CATALOG_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const actionCode = `CATALOG_CATEGORY_${action}`
  const beforeSnapshot = action === 'DELETE' ? { ...snapshot(before), deletedProductIds: [...deletedProductIds] } : snapshot(before)
  const afterSnapshot = after ? snapshot(after) : null
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, actorUserId: actor.userId,
    originNodeKey, chainKey, chainSequence: chainSequence.toString(), previousEventHash,
    actionCode, resourceId: before.id, occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, actorUserId: actor.userId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode, resourceType: 'CATEGORY', resourceId: before.id, resourceCodeSnapshot: before.code,
    resourceVersionBefore: before.version, resourceVersionAfter: after?.version ?? null,
    beforeSnapshot, afterSnapshot: afterSnapshot ?? Prisma.DbNull,
    beforeStateHash: digest(beforeSnapshot), afterStateHash: afterSnapshot ? digest(afterSnapshot) : null,
    hasFieldChanges: true, isSecurityRelevant: action === 'DELETE',
    containsPersonalData: false, containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'catalog.categories.v1', payloadRedacted: true,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1, occurredAt
  }, select: { id: true } })
}
