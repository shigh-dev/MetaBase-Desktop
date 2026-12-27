// Repo: src/main/modules/purchasing/purchasing.orders.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchasingActor } from './purchasing.permission-definitions'

interface OrderState {
  readonly id: string
  readonly version: number
  readonly status: string
  readonly expectedLineCount: number
}

export interface PurchaseOrderAuditInput {
  readonly actionCode: 'PURCHASE_ORDER_CREATE' | 'PURCHASE_ORDER_REPLACE_DRAFT'
  readonly legalEntityId: string
  readonly branchId: string
  readonly before: OrderState | null
  readonly after: OrderState
  readonly fields: readonly string[]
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
    .map(([k, item]) => `${JSON.stringify(k)}:${canonical(item)}`).join(',')}}`
  throw new Error('INVALID_PURCHASE_AUDIT_VALUE')
}

const digest = (value: unknown): string => createHash('sha256')
  .update(canonical(value), 'utf8').digest('hex')

/** Hash complete document line semantics without persisting supplier/product PII to AuditEvent. */
export function fingerprintPurchaseOrderLines(lines: readonly {
  lineKey: string; lineNumber: number; productId: string; productVariantId: string;
  unitId: string; unitOwnerKey: string; currencyCode: string;
  orderedQuantityScaled: bigint; orderedBaseQuantityScaled: bigint;
  quantityScale: number; baseQuantityScale: number;
  conversionNumerator: bigint; conversionDenominator: bigint;
  unitPriceScaled: bigint; unitPriceScale: number;
  subtotalMinor: bigint | null; lineTotalMinor: bigint | null
  warehouseId?:string|null;priceSelectionMode?:string|null;priceListIdSnapshot?:string|null;priceListItemIdSnapshot?:string|null
}[]): string {
  return digest([...lines].sort((a, b) => a.lineNumber - b.lineNumber).map((line) => ({
    lineKey: line.lineKey, lineNumber: line.lineNumber,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, unitOwnerKey: line.unitOwnerKey,
    currencyCode: line.currencyCode,
    orderedQuantityScaled: line.orderedQuantityScaled.toString(),
    orderedBaseQuantityScaled: line.orderedBaseQuantityScaled.toString(),
    quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    unitPriceScaled: line.unitPriceScaled.toString(),
    unitPriceScale: line.unitPriceScale,
    subtotalMinor: line.subtotalMinor?.toString() ?? null,
    lineTotalMinor: line.lineTotalMinor?.toString() ?? null,
    ...(line.warehouseId||line.priceSelectionMode?{warehouseId:line.warehouseId??null,priceSelectionMode:line.priceSelectionMode??null,priceListIdSnapshot:line.priceListIdSnapshot??null,priceListItemIdSnapshot:line.priceListItemIdSnapshot??null}:{})
  })))
}

export async function appendPurchaseOrderAudit(
  tx: Prisma.TransactionClient,
  actor: PurchasingActor,
  entry: PurchaseOrderAuditInput
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !entry.legalEntityId || !entry.branchId || !entry.after.id ||
    entry.after.status !== 'DRAFT' ||
    !Number.isInteger(entry.after.expectedLineCount) || entry.after.expectedLineCount < 1 ||
    (entry.before === null && entry.after.version !== 1) ||
    (entry.before !== null &&
      (entry.before.id !== entry.after.id || entry.before.status !== 'DRAFT' ||
        entry.after.version !== entry.before.version + 1)) ||
    !/^[a-f0-9]{64}$/.test(entry.afterLinesDigest) ||
    (entry.before === null ? entry.beforeLinesDigest !== null :
      !/^[a-f0-9]{64}$/.test(entry.beforeLinesDigest ?? '')) ||
    entry.fields.length === 0 || entry.fields.length > 30 ||
    entry.fields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))) {
    throw new Error('INVALID_PURCHASE_ORDER_AUDIT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `purchasing.orders.local.v1:${originNodeKey}`
  const prior = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' }
  })
  const chainSequence = (prior?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('PURCHASE_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = entry.before === null ? null : {
    status: entry.before.status, version: entry.before.version,
    expectedLineCount: entry.before.expectedLineCount,
    linesDigest: entry.beforeLinesDigest
  }
  const afterSnapshot = { status: entry.after.status,
    version: entry.after.version, expectedLineCount: entry.after.expectedLineCount,
    linesDigest: entry.afterLinesDigest }
  const changedFieldsSnapshot = { names: [...new Set(entry.fields)].sort() }
  const changeSetHash = digest(changedFieldsSnapshot)
  const previousEventHash = prior?.eventHash ?? null
  const metadata = { format: 'purchasing.orders.local.v1',
    containsFinancialPosting: false }
  const envelope = {
    ...metadata, eventId, tenantId: actor.tenantId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    originNodeKey, chainKey, chainSequence: chainSequence.toString(),
    previousEventHash, actionCode: entry.actionCode,
    resourceType: 'PURCHASE_ORDER', resourceId: entry.after.id,
    resourceVersionBefore: entry.before?.version ?? null,
    resourceVersionAfter: entry.after.version,
    resourceLegalEntityId: entry.legalEntityId, resourceBranchId: entry.branchId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot,
    afterSnapshot, changedFieldsSnapshot, changeSetHash
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: entry.legalEntityId,
    branchId: entry.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: entry.actionCode,
    resourceType: 'PURCHASE_ORDER', resourceId: entry.after.id,
    resourceVersionBefore: entry.before?.version ?? null,
    resourceVersionAfter: entry.after.version,
    resourceLegalEntityId: entry.legalEntityId, resourceBranchId: entry.branchId,
    hasFieldChanges: true,
    beforeStateHash: beforeSnapshot === null ? null : digest(beforeSnapshot),
    afterStateHash: digest(afterSnapshot), changeSetHash,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'purchasing.orders.status-only.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1, metadata, occurredAt
  }, select: { id: true } })
}
