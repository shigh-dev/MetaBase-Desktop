import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

type HoldType = 'STOCK_RESERVATION' | 'STOCK_ALLOCATION'
type HoldAction = 'HOLD_CREATE' | 'HOLD_RELEASE' | 'HOLD_FULFILL'

export interface InventoryHoldAuditInput {
  readonly resourceType: HoldType
  readonly actionCode: HoldAction
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly before: { id: string; version: number; status: string } | null
  readonly after: { id: string; version: number; status: string }
  readonly changedFields: readonly string[]
}

function stable(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (typeof value === 'object') {
    const items = Object.entries(value as Record<string, unknown>)
      .filter(([, val]) => val !== undefined).sort(([a], [b]) => a.localeCompare(b))
    return `{${items.map(([key, val]) => `${JSON.stringify(key)}:${stable(val)}`).join(',')}}`
  }
  throw new Error('INVALID_INVENTORY_AUDIT_DATA')
}
const hash = (input: unknown): string => createHash('sha256')
  .update(stable(input), 'utf8').digest('hex')

/** Redacted audit: resource identity, status, version and changed field NAMES only. */
export async function appendInventoryHoldAudit(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  input: InventoryHoldAuditInput
): Promise<void> {
  const { before, after } = input
  if (!actor.tenantId || !actor.userId || !actor.deviceId || !actor.membershipId ||
    !input.legalEntityId || !input.branchId || !input.warehouseId || !after.id ||
    !Number.isSafeInteger(after.version) || after.version < 1 ||
    before !== null && (before.id !== after.id || !Number.isSafeInteger(before.version) ||
      after.version !== before.version + 1) ||
    before === null && after.version !== 1 ||
    input.changedFields.length === 0 || input.changedFields.length > 64 ||
    input.changedFields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))) {
    throw new Error('INVALID_INVENTORY_AUDIT_CONTEXT')
  }
  const beforeSnapshot = before ? { version: before.version, status: before.status } : null
  const afterSnapshot = { version: after.version, status: after.status }
  const changedFieldsSnapshot = { names: [...new Set(input.changedFields)].sort() }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `inventory.holds.local.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('INVENTORY_AUDIT_SEQUENCE_EXHAUSTED')
  }
  const eventId = randomUUID()
  const occurredAt = new Date()
  const previousEventHash = previous?.eventHash ?? null
  const changeSetHash = hash(changedFieldsSnapshot)
  const metadata = { format: 'inventory.holds.local.v1', warehouseId: input.warehouseId }
  const envelope = {
    ...metadata, eventId, tenantId: actor.tenantId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'DATA_CHANGE', outcome: 'SUCCESS', origin: 'DESKTOP', originNodeKey,
    chainKey, chainSequence: chainSequence.toString(), previousEventHash,
    actionCode: input.actionCode, reasonCode: null,
    resourceType: input.resourceType, resourceId: after.id,
    resourceVersionBefore: before?.version ?? null, resourceVersionAfter: after.version,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot,
    changedFieldsSnapshot, changeSetHash
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'DATA_CHANGE', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode: input.actionCode, reasonCode: null,
    resourceType: input.resourceType, resourceId: after.id,
    resourceVersionBefore: before?.version ?? null,
    resourceVersionAfter: after.version,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    beforeStateHash: beforeSnapshot === null ? null : hash(beforeSnapshot),
    afterStateHash: hash(afterSnapshot), changeSetHash,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'CONFIDENTIAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'inventory.holds.status-only.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1, metadata, occurredAt
  }, select: { id: true } })
}
