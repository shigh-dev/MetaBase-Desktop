// src\main\modules\purchase-returns\purchase-returns.lifecycle.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'

export interface PurchaseReturnLifecycleAuditInput {
  readonly legalEntityId: string
  readonly branchId: string
  readonly resourceType: 'PURCHASE_RETURN' | 'APPROVAL_REQUEST'
  readonly resourceId: string
  readonly actionCode: string
  readonly beforeStatus: string
  readonly afterStatus: string
  readonly beforeVersion: number
  readonly afterVersion: number
  readonly sourceInvoiceId: string
  readonly fingerprint: string
}

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`
  throw new Error('INVALID_PURCHASE_RETURN_AUDIT_VALUE')
}

function digest(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex')
}

export async function appendPurchaseReturnLifecycleAudit(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: PurchaseReturnLifecycleAuditInput
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.branchId || !input.resourceId ||
    !input.sourceInvoiceId || !/^[A-Z_]{4,80}$/.test(input.actionCode) ||
    !/^[a-f0-9]{64}$/.test(input.fingerprint) ||
    !Number.isSafeInteger(input.beforeVersion) || input.beforeVersion < 1 ||
    input.afterVersion !== input.beforeVersion + 1 ||
    input.beforeStatus === input.afterStatus) throw new Error('INVALID_RETURN_LIFECYCLE_AUDIT')
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `purchase-returns.lifecycle.v1:${originNodeKey}`
  const prior = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (prior?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('PURCHASE_RETURN_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = {
    status: input.beforeStatus, version: input.beforeVersion,
    fingerprint: input.fingerprint
  }
  const afterSnapshot = {
    status: input.afterStatus, version: input.afterVersion,
    fingerprint: input.fingerprint
  }
  const changedFieldsSnapshot = { names: ['status', 'version'] }
  const previousEventHash = prior?.eventHash ?? null
  const envelope = {
    eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    resourceType: input.resourceType, resourceId: input.resourceId,
    actionCode: input.actionCode, sourceInvoiceId: input.sourceInvoiceId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot,
    changedFieldsSnapshot
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: input.resourceType === 'APPROVAL_REQUEST' ?
      'APPROVAL' : 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.resourceId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: input.sourceInvoiceId,
    resourceVersionBefore: input.beforeVersion,
    resourceVersionAfter: input.afterVersion,
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    beforeStateHash: digest(beforeSnapshot), afterStateHash: digest(afterSnapshot),
    changeSetHash: digest(changedFieldsSnapshot), hasFieldChanges: true,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'purchase-returns.lifecycle.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence,
    previousEventHash, eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: false },
    occurredAt
  }, select: { id: true } })
}
