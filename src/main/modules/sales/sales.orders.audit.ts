// src\main\modules\sales\sales.orders.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

interface AuditOrderState {
  readonly id: string
  readonly status: string
  readonly version: number
  readonly expectedLineCount: number
}

export interface SalesDraftAuditEntry {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: 'SALES_ORDER_CREATE_DRAFT' | 'SALES_ORDER_REPLACE_DRAFT'
  readonly before: AuditOrderState | null
  readonly after: AuditOrderState
  readonly beforeDigest: string | null
  readonly afterDigest: string
}

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, value]) => value !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${JSON.stringify(key)}:${canonical(value)}`).join(',')}}`
  throw new Error('INVALID_SALES_AUDIT_INPUT')
}

function sha256(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex')
}

export function fingerprintSalesOrderLines(lines: readonly {
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly currencyCode: string
  readonly orderedQuantityScaled: bigint
  readonly orderedBaseQuantityScaled: bigint
  readonly grossAmountMinor: bigint
  readonly unitPriceScaled: bigint
  readonly unitPriceScale: number
  readonly warehouseId?: string | null
  readonly priceListIdSnapshot?: string | null
  readonly priceSelectionMode?: string | null
  readonly priceListItemIdSnapshot?: string | null
}[]): string {
  return sha256([...lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map((line) => ({
    lineKey: line.lineKey, productId: line.productId,
    productVariantId: line.productVariantId, unitId: line.unitId,
    currencyCode: line.currencyCode,
    orderedQuantityScaled: line.orderedQuantityScaled.toString(),
    orderedBaseQuantityScaled: line.orderedBaseQuantityScaled.toString(),
    grossAmountMinor: line.grossAmountMinor.toString(),
    unitPriceScaled: line.unitPriceScaled.toString(),
    unitPriceScale: line.unitPriceScale,
    ...(line.priceSelectionMode || line.warehouseId ? {warehouseId:line.warehouseId??null,priceSelectionMode:line.priceSelectionMode??null,priceListIdSnapshot:line.priceListIdSnapshot??null,priceListItemIdSnapshot:line.priceListItemIdSnapshot??null}: {})
  })))
}

export async function appendSalesDraftAudit(
  tx: Prisma.TransactionClient, actor: SalesActor, entry: SalesDraftAuditEntry
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !entry.legalEntityId || !entry.branchId || entry.after.status !== 'DRAFT' ||
    !entry.after.id || entry.after.expectedLineCount < 1 ||
    entry.after.expectedLineCount > 100 || !Number.isInteger(entry.after.expectedLineCount) ||
    (entry.before === null && (entry.after.version !== 1 || entry.beforeDigest !== null)) ||
    (entry.before !== null && (entry.before.status !== 'DRAFT' ||
      entry.before.id !== entry.after.id || entry.after.version !== entry.before.version + 1)) ||
    !/^[0-9a-f]{64}$/.test(entry.afterDigest) ||
    (entry.before !== null && !/^[0-9a-f]{64}$/.test(entry.beforeDigest ?? ''))) {
    throw new Error('INVALID_SALES_DRAFT_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `sales.orders.drafts.v1:${originNodeKey}`
  const last = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true },
  orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('SALES_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = entry.before === null ? null : {
    status: entry.before.status, version: entry.before.version,
    expectedLineCount: entry.before.expectedLineCount, linesDigest: entry.beforeDigest
  }
  const afterSnapshot = {
    status: entry.after.status, version: entry.after.version,
    expectedLineCount: entry.after.expectedLineCount, linesDigest: entry.afterDigest
  }
  const changedFieldsSnapshot = { names: [
    'status', 'customerPartyId', 'fulfillmentWarehouseId', 'orderCode',
    'lines', 'currencyTotalsSnapshot', 'version'
  ] }
  const previousEventHash = last?.eventHash ?? null
  const envelope = {
    eventId, tenantId: actor.tenantId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actionCode: entry.actionCode, resourceId: entry.after.id,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot,
    changedFieldsSnapshot
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: entry.legalEntityId,
    branchId: entry.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: entry.actionCode,
    resourceType: 'SALES_ORDER', resourceId: entry.after.id,
    resourceLegalEntityId: entry.legalEntityId, resourceBranchId: entry.branchId,
    resourceVersionBefore: entry.before?.version ?? null,
    resourceVersionAfter: entry.after.version,
    beforeSnapshot: beforeSnapshot === null ? Prisma.DbNull : beforeSnapshot,
    afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: beforeSnapshot === null ? null : sha256(beforeSnapshot),
    afterStateHash: sha256(afterSnapshot),
    changeSetHash: sha256(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.orders.drafts.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: sha256(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { version: 1, financialPosting: false, stockPosting: false,
      taxCalculationStatus: 'PENDING' }, occurredAt
  }, select: { id: true } })
}
