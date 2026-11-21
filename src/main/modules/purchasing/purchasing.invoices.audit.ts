// src\main\modules\purchasing\purchasing.invoices.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { PurchasingActor } from './purchasing.permission-definitions'

export async function appendPurchaseInvoiceDraftAudit(
  tx: Prisma.TransactionClient, actor: PurchasingActor, input: {
    readonly legalEntityId: string
    readonly branchId: string
    readonly invoiceId: string
    readonly sourceReceiptId: string
    readonly invoiceLineCount: number
    readonly totalsDigest: string
  }
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.branchId || !input.invoiceId ||
    !input.sourceReceiptId || input.invoiceLineCount < 1 ||
    !/^[a-f0-9]{64}$/.test(input.totalsDigest)) {
    throw new Error('INVALID_PURCHASE_INVOICE_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `purchasing.invoices.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) {
    throw new Error('PURCHASE_INVOICE_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const afterSnapshot = { status: 'DRAFT', version: 1,
    sourceReceiptId: input.sourceReceiptId,
    invoiceLineCount: input.invoiceLineCount, totalsDigest: input.totalsDigest }
  const changedFieldsSnapshot = { names: ['status', 'sourceEventId',
    'lines', 'currencyTotalsSnapshot'] }
  const hash = (value: unknown) => createHash('sha256')
    .update(JSON.stringify(value), 'utf8').digest('hex')
  const metadata = { format: 'purchasing.invoices.v1', financialPosting: false }
  const envelope = { eventId, tenantId: actor.tenantId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    originNodeKey, chainKey, chainSequence: chainSequence.toString(),
    previousEventHash: previous?.eventHash ?? null,
    actionCode: 'PURCHASE_INVOICE_CREATE_DRAFT', resourceType: 'PURCHASE_INVOICE',
    resourceId: input.invoiceId, afterSnapshot, occurredAt: occurredAt.toISOString() }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: 'PURCHASE_INVOICE_CREATE_DRAFT',
    resourceType: 'PURCHASE_INVOICE', resourceId: input.invoiceId,
    resourceVersionBefore: null, resourceVersionAfter: 1,
    resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId,
    beforeSnapshot: Prisma.DbNull, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, afterStateHash: hash(afterSnapshot),
    changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'purchasing.invoices.draft.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: hash(envelope), metadata, occurredAt
  }, select: { id: true } })
}
