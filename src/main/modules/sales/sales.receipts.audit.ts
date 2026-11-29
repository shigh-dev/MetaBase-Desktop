// src/main/modules/sales/sales.receipts.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

export interface SalesReceiptAudit {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: string
  readonly resourceType: 'JOURNAL_ENTRY' | 'PAYMENT' | 'PAYMENT_ALLOCATION'
  readonly before: { readonly id: string; readonly status: string; readonly version: number } | null
  readonly after: { readonly id: string; readonly status: string; readonly version: number }
  readonly changedFields: readonly string[]
  readonly lineFingerprint?: string
  readonly financialPosting?: true
}

function stringify(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stringify).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stringify(item)}`).join(',')}}`
  throw new Error('INVALID_SALES_RECEIPT_AUDIT_VALUE')
}

function sha(value: unknown): string {
  return createHash('sha256').update(stringify(value), 'utf8').digest('hex')
}

export async function appendSalesReceiptAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, input: SalesReceiptAudit
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.branchId || !input.after.id ||
    !/^[A-Z_]{3,70}$/.test(input.actionCode) ||
    !input.changedFields.length || input.changedFields.length > 32 ||
    input.changedFields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field)) ||
    (input.lineFingerprint !== undefined && !/^[a-f0-9]{64}$/.test(input.lineFingerprint)) ||
    (input.before === null && input.after.version !== 1) ||
    (input.before !== null && (input.before.id !== input.after.id ||
      input.after.version !== input.before.version + 1))) {
    throw new Error('INVALID_SALES_RECEIPT_DOCUMENT_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `sales.receipts.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('SALES_RECEIPT_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = input.before ? { status: input.before.status, version: input.before.version } : null
  const afterSnapshot = { status: input.after.status, version: input.after.version,
    lineFingerprint: input.lineFingerprint ?? null }
  const changedFieldsSnapshot = { names: [...new Set(input.changedFields)].sort() }
  const changeSetHash = sha(changedFieldsSnapshot)
  const metadata = { format: 'sales.receipts.v1', financialPosting: input.financialPosting === true }
  const envelope = { ...metadata, eventId, tenantId: actor.tenantId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER', category: 'BUSINESS_OPERATION',
    outcome: 'SUCCESS', origin: 'DESKTOP', originNodeKey, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash: previous?.eventHash ?? null,
    actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.after.id, resourceVersionBefore: input.before?.version ?? null,
    resourceVersionAfter: input.after.version, resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId, occurredAt: occurredAt.toISOString(),
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot, changeSetHash }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.actionCode, resourceType: input.resourceType, resourceId: input.after.id,
    resourceVersionBefore: input.before?.version ?? null,
    resourceVersionAfter: input.after.version,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    beforeSnapshot: beforeSnapshot ?? Prisma.DbNull, afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: beforeSnapshot ? sha(beforeSnapshot) : null,
    afterStateHash: sha(afterSnapshot), changeSetHash, containsPersonalData: false,
    containsSensitiveData: false, isFinancialEvent: input.financialPosting === true, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.receipts.status-only.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: sha(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata, occurredAt
  }, select: { id: true } })
}
