// src\main\modules\sales-returns\sales-returns.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'

export async function appendSalesReturnDraftAudit(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, input: {
    legalEntityId: string; branchId: string; returnId: string; invoiceId: string;
    lineCount: number; sourceDigest: string; totalMinor: string
  }): Promise<void> {
  if (!input.returnId || !input.invoiceId || input.lineCount < 1 || input.lineCount > 100 ||
    !/^[a-f0-9]{64}$/.test(input.sourceDigest)) throw new Error('INVALID_RETURN_AUDIT')
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `sales-returns.draft.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('RETURN_AUDIT_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const afterSnapshot = {
    status: 'DRAFT', version: 1, originalSalesInvoiceId: input.invoiceId,
    lineCount: input.lineCount, totalMinor: input.totalMinor, sourceDigest: input.sourceDigest,
    taxReviewRequired: true, refundPostingEnabled: false, stockPostingEnabled: false
  }
  const changedFieldsSnapshot = { names: [
    'status', 'originalSalesInvoiceId', 'lines', 'currencyTotalsSnapshot', 'version'
  ] }
  const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    resourceId: input.returnId, actorUserId: actor.userId,
    occurredAt: occurredAt.toISOString(), afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: 'SALES_RETURN_CREATE_DRAFT', resourceType: 'SALES_RETURN',
    resourceId: input.returnId, resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId, resourceVersionBefore: null,
    resourceVersionAfter: 1, beforeSnapshot: Prisma.DbNull,
    afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: null, afterStateHash: digest(afterSnapshot),
    changeSetHash: digest(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales-returns.draft.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1, metadata: { posted: false }, occurredAt
  }, select: { id: true } })
}
