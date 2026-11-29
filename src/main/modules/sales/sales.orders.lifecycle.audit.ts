// src/main/modules/sales/sales.orders.lifecycle.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export async function appendSalesLifecycleAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, input: {
    legalEntityId: string; branchId: string; orderId: string;
    beforeVersion: number; afterVersion: number;
    beforeStatus: 'DRAFT'; afterStatus: 'CANCELLED' | 'CONFIRMED';
    linesDigest: string
    creditAccepted?: true
    scopeDigest?: string
  }
): Promise<string> {
  if (input.afterVersion !== input.beforeVersion + 1 ||
    !/^[0-9a-f]{64}$/.test(input.linesDigest)) throw new Error('INVALID_SALES_LIFECYCLE_AUDIT')
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `sales.orders.lifecycle.v1:${originNodeKey}`
  const last = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) throw new Error('AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = { status: input.beforeStatus, version: input.beforeVersion,
    linesDigest: input.linesDigest }
  const local = input.afterStatus === 'CONFIRMED'
  if (local && (input.creditAccepted !== true || !/^[0-9a-f]{64}$/.test(input.scopeDigest ?? ''))) throw new Error('INVALID_SALES_LIFECYCLE_AUDIT')
  const actionCode = local ? 'SALES_ORDER_CONFIRM_LOCAL' : 'SALES_ORDER_CANCEL_DRAFT'
  const afterSnapshot = { status: input.afterStatus, version: input.afterVersion,
    linesDigest: input.linesDigest, ...(local ? { creditAccepted: true, scopeDigest: input.scopeDigest! } : {}) }
  const changedFieldsSnapshot = { names: local ? ['status', 'version', 'approvedAt', 'confirmedAt',
    'creditCheckPassed', 'approvalReference', 'taxSummarySnapshot', 'currencyTotalsSnapshot', 'fulfillmentPolicy', 'lines'] :
    ['status', 'version', 'cancelledAt', 'lines'] }
  const previousEventHash = last?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actionCode, resourceId: input.orderId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode,
    resourceType: 'SALES_ORDER', resourceId: input.orderId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: input.beforeVersion, resourceVersionAfter: input.afterVersion,
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: hash(beforeSnapshot), afterStateHash: hash(afterSnapshot),
    changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.orders.lifecycle.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: false }, occurredAt
  }, select: { id: true } })
  return eventId
}
