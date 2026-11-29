// src/main/modules/purchase-returns/purchase-returns.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import type { ResolvedPurchaseReturnLine } from './purchase-returns.policies'

interface ReturnAuditState {
  readonly id: string
  readonly version: number
  readonly expectedLineCount: number
  readonly status: string
}

export interface PurchaseReturnDraftAuditEntry {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: 'PURCHASE_RETURN_CREATE_DRAFT' | 'PURCHASE_RETURN_REPLACE_DRAFT'
  readonly before: ReturnAuditState | null
  readonly after: ReturnAuditState
  readonly originalInvoiceId: string
  readonly beforeLinesDigest: string | null
  readonly afterLinesDigest: string
}

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  throw new Error('INVALID_PURCHASE_RETURN_AUDIT_INPUT')
}

function hash(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex')
}

export function fingerprintPurchaseReturnLines(lines: readonly {
  readonly lineKey: string
  readonly originalPurchaseInvoiceLineId: string
  readonly returnedQuantityScaled: bigint
  readonly returnedBaseQuantityScaled: bigint
  readonly grossAmountMinor: bigint
  readonly discountMinor: bigint
  readonly taxMinor: bigint
  readonly lineTotalMinor: bigint
  readonly currencyCode: string
  readonly reason: string
  readonly disposition: string
}[]): string {
  return hash([...lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map((line) => ({
    lineKey: line.lineKey,
    originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId,
    returnedQuantityScaled: line.returnedQuantityScaled.toString(),
    returnedBaseQuantityScaled: line.returnedBaseQuantityScaled.toString(),
    grossAmountMinor: line.grossAmountMinor.toString(),
    ...(line.discountMinor !== 0n || line.taxMinor !== 0n ? {
      discountMinor: line.discountMinor.toString(), taxMinor: line.taxMinor.toString(),
      lineTotalMinor: line.lineTotalMinor.toString()
    } : {}),
    currencyCode: line.currencyCode, reason: line.reason,
    disposition: line.disposition
  })))
}

export function resolvedReturnLinesDigest(lines: readonly ResolvedPurchaseReturnLine[]): string {
  return fingerprintPurchaseReturnLines(lines)
}

export async function appendPurchaseReturnDraftAudit(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  entry: PurchaseReturnDraftAuditEntry
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !entry.legalEntityId || !entry.branchId || !entry.after.id ||
    !entry.originalInvoiceId || entry.after.status !== 'DRAFT' ||
    entry.after.expectedLineCount < 1 || entry.after.expectedLineCount > 100 ||
    !Number.isInteger(entry.after.expectedLineCount) ||
    (entry.before === null && (entry.after.version !== 1 || entry.beforeLinesDigest !== null)) ||
    (entry.before !== null && (entry.before.status !== 'DRAFT' ||
      entry.before.id !== entry.after.id ||
      entry.after.version !== entry.before.version + 1)) ||
    !/^[0-9a-f]{64}$/.test(entry.afterLinesDigest) ||
    (entry.before !== null && !/^[0-9a-f]{64}$/.test(entry.beforeLinesDigest ?? ''))) {
    throw new Error('INVALID_PURCHASE_RETURN_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `purchase-returns.drafts.v1:${originNodeKey}`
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
  const beforeSnapshot = entry.before === null ? null : {
    status: entry.before.status, version: entry.before.version,
    expectedLineCount: entry.before.expectedLineCount,
    linesDigest: entry.beforeLinesDigest
  }
  const afterSnapshot = {
    status: entry.after.status, version: entry.after.version,
    expectedLineCount: entry.after.expectedLineCount,
    linesDigest: entry.afterLinesDigest
  }
  const changedFieldsSnapshot = { names: [
    'status', 'reason', 'description', 'lines', 'currencyTotalsSnapshot', 'version'
  ] }
  const previousEventHash = prior?.eventHash ?? null
  const envelope = {
    eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    resourceId: entry.after.id, actionCode: entry.actionCode,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot,
    changedFieldsSnapshot, originalInvoiceId: entry.originalInvoiceId
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId,
    legalEntityId: entry.legalEntityId, branchId: entry.branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: entry.actionCode, resourceType: 'PURCHASE_RETURN',
    resourceId: entry.after.id,
    resourceLegalEntityId: entry.legalEntityId,
    resourceBranchId: entry.branchId,
    sourceDocumentType: 'PURCHASE_INVOICE',
    sourceDocumentId: entry.originalInvoiceId,
    resourceVersionBefore: entry.before?.version ?? null,
    resourceVersionAfter: entry.after.version,
    beforeSnapshot: beforeSnapshot === null ? Prisma.DbNull : beforeSnapshot,
    afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: beforeSnapshot === null ? null : hash(beforeSnapshot),
    afterStateHash: hash(afterSnapshot), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'purchase-returns.drafts.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: false },
    occurredAt
  }, select: { id: true } })
}
