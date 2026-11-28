// src/main/modules/inventory/inventory.transfers.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

export type TransferAuditResource =
  'STOCK_TRANSFER' | 'STOCK_TRANSFER_LINE' | 'STOCK_TRANSFER_SHIPMENT' |
  'STOCK_TRANSFER_RECEIPT' | 'APPROVAL_REQUEST'

export interface TransferAuditChange {
  readonly legalEntityId: string
  readonly branchId: string
  readonly resourceType: TransferAuditResource
  readonly actionCode: string
  readonly before: { id: string; status: string; version: number } | null
  readonly after: { id: string; status: string; version: number }
  readonly fields: readonly string[]
}

function stable(x: unknown): string {
  if (x === null || typeof x === 'string' || typeof x === 'boolean' ||
    typeof x === 'number' && Number.isFinite(x)) return JSON.stringify(x)
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`
  if (typeof x === 'object') return `{${Object.entries(x as Record<string, unknown>)
    .filter(([,v]) => v !== undefined).sort(([a],[b]) => a.localeCompare(b))
    .map(([k,v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  throw new Error('TRANSFER_AUDIT_NOT_CANONICAL')
}
const sha = (value: unknown): string => createHash('sha256').update(stable(value)).digest('hex')


export async function appendInventoryTransferAudit(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor, change: TransferAuditChange
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !change.after.id || !change.legalEntityId || !change.branchId ||
    !/^[A-Z_]{3,64}$/.test(change.actionCode) ||
    !Number.isSafeInteger(change.after.version) || change.after.version < 1 ||
    (change.before === null ? change.after.version !== 1 :
      change.before.id !== change.after.id ||
      change.after.version !== change.before.version + 1) ||
    !change.fields.length || change.fields.length > 40 ||
    change.fields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))) {
    throw new Error('TRANSFER_AUDIT_INVALID')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `inventory.transfers.local.v1:${originNodeKey}`
  const beforeSnapshot = change.before && {
    status: change.before.status, version: change.before.version
  }
  const afterSnapshot = { status: change.after.status, version: change.after.version }
  const changedFieldsSnapshot = { names: [...new Set(change.fields)].sort() }
  const prior = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { eventHash: true, chainSequence: true } })
  const chainSequence = (prior?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9_223_372_036_854_775_807n) throw new Error('TRANSFER_AUDIT_LIMIT')
  const occurredAt = new Date()
  const eventId = randomUUID()
  const previousEventHash = prior?.eventHash ?? null
  const changeSetHash = sha(changedFieldsSnapshot)
  const metadata = { format: 'inventory.transfers.local.v1' }
  const envelope = { ...metadata, eventId, tenantId: actor.tenantId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER', category: 'DATA_CHANGE',
    outcome: 'SUCCESS', origin: 'DESKTOP', originNodeKey, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actionCode: change.actionCode, reasonCode: null,
    resourceType: change.resourceType, resourceId: change.after.id,
    resourceVersionBefore: change.before?.version ?? null,
    resourceVersionAfter: change.after.version,
    resourceLegalEntityId: change.legalEntityId, resourceBranchId: change.branchId,
    occurredAt: occurredAt.toISOString(), beforeSnapshot: beforeSnapshot ?? null,
    afterSnapshot, changedFieldsSnapshot, changeSetHash }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: change.legalEntityId,
    branchId: change.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'DATA_CHANGE', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: change.actionCode, reasonCode: null,
    resourceType: change.resourceType, resourceId: change.after.id,
    resourceVersionBefore: change.before?.version ?? null,
    resourceVersionAfter: change.after.version,
    resourceLegalEntityId: change.legalEntityId, resourceBranchId: change.branchId,
    hasFieldChanges: true, beforeStateHash: beforeSnapshot ? sha(beforeSnapshot) : null,
    ...(beforeSnapshot ? { beforeSnapshot } : {}), afterSnapshot, changedFieldsSnapshot,
    afterStateHash: sha(afterSnapshot), changeSetHash,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'CONFIDENTIAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'inventory.transfers.status-only.v1',
    payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: sha(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1, metadata, occurredAt
  }, select: { id: true } })
}
