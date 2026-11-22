// src\main\modules\sales\sales.invoices.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export async function appendSalesInvoiceDraftAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, input: {
    legalEntityId: string; branchId: string; invoiceId: string;
    deliveryId: string; orderId: string; lineCount: number;
    totalsDigest: string
  }
): Promise<void> {
  if (input.lineCount < 1 || input.lineCount > 100 ||
    !/^[0-9a-f]{64}$/.test(input.totalsDigest)) {
    throw new Error('INVALID_INVOICE_AUDIT')
  }
  const chainKey = `sales.invoices.draft.v1:desktop:${actor.deviceId}`
  const originNodeKey = `desktop:${actor.deviceId}`
  const last = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('AUDIT_CHAIN_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const afterSnapshot = { invoiceId: input.invoiceId, deliveryId: input.deliveryId,
    orderId: input.orderId, status: 'DRAFT', version: 1,
    expectedLineCount: input.lineCount, totalsDigest: input.totalsDigest,
    taxFinalized: false, financialPosting: false }
  const changedFieldsSnapshot = { names: ['status', 'source', 'lines',
    'currencyTotals', 'taxSummarySnapshot', 'version'] }
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash: last?.eventHash ?? null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actionCode: 'SALES_INVOICE_CREATE_DRAFT', resourceId: input.invoiceId,
    occurredAt: occurredAt.toISOString(), afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: 'SALES_INVOICE_CREATE_DRAFT',
    resourceType: 'SALES_INVOICE', resourceId: input.invoiceId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: null, resourceVersionAfter: 1,
    beforeSnapshot: Prisma.DbNull, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: null,
    afterStateHash: hash(afterSnapshot), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.invoices.draft.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash: last?.eventHash ?? null,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { taxFinalized: false, financialPosting: false, stockPosting: false },
    occurredAt
  }, select: { id: true } })
}
