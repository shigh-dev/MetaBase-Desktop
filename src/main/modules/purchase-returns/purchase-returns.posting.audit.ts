// src\main\modules\purchase-returns\purchase-returns.posting.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'

export interface PurchaseReturnStockAuditPayload {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
  readonly invoiceId: string
  readonly beforeVersion: number
  readonly afterVersion: number
  readonly lineCount: number
  readonly movementIds: readonly string[]
  readonly lineFingerprint: string
  readonly costDigest: string
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export async function appendPurchaseReturnStockAudit(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: PurchaseReturnStockAuditPayload
): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(input.lineFingerprint) || !/^[a-f0-9]{64}$/.test(input.costDigest) ||
    input.beforeVersion < 1 || input.afterVersion !== input.beforeVersion + 1 ||
    input.lineCount < 1 || input.lineCount > 100 ||
    input.movementIds.length !== input.lineCount ||
    new Set(input.movementIds).size !== input.movementIds.length) {
    throw new Error('INVALID_PURCHASE_RETURN_STOCK_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `purchase-returns.stock-posting.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('PURCHASE_RETURN_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = { status: 'APPROVED', version: input.beforeVersion,
    lineFingerprint: input.lineFingerprint }
  const afterSnapshot = { status: 'POSTED', version: input.afterVersion,
    lineCount: input.lineCount, lineFingerprint: input.lineFingerprint,
    movementDigest: digest([...input.movementIds].sort()), costDigest: input.costDigest }
  const changedFieldsSnapshot = { names: ['status', 'version', 'postedLineCount',
    'lines', 'stockMovements', 'stockBalances'] }
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    resourceId: input.returnId, occurredAt: occurredAt.toISOString(),
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'INVENTORY_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: 'PURCHASE_RETURN_POST_STOCK',
    resourceType: 'PURCHASE_RETURN', resourceId: input.returnId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: input.invoiceId,
    resourceVersionBefore: input.beforeVersion,
    resourceVersionAfter: input.afterVersion,
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    beforeStateHash: digest(beforeSnapshot), afterStateHash: digest(afterSnapshot),
    changeSetHash: digest(changedFieldsSnapshot), hasFieldChanges: true,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'purchase-returns.stock-posting.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence,
    previousEventHash, eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: true,
      lineCount: input.lineCount, movementDigest: digest([...input.movementIds].sort()) },
    occurredAt
  }, select: { id: true } })
}
