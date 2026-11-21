import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'

export type WarehouseAuditVerificationStatus = 'VALID_LOCAL_PREFIX' | 'BROKEN' | 'INCOMPLETE'

export interface WarehouseAuditVerification {
  readonly status: WarehouseAuditVerificationStatus
  readonly checkedEvents: number
  readonly totalEvents: number
  readonly firstInvalidSequence: string | null
  readonly reason: string | null
  readonly scope: 'SINGLE_DEVICE_LOCAL_CHAIN'
}

type Tx = Prisma.TransactionClient

function canonical(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  }
  throw new Error('INVALID_WAREHOUSE_AUDIT_VALUE')
}

function sha256(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex')
}

type EventRow = {
  eventId: string; tenantId: string;
  actorUserId: string | null; actorMembershipId: string | null;
  actorDeviceId: string | null;
  actorKind: string; category: string; outcome: string; origin: string;
  originNodeKey: string; chainKey: string; chainSequence: bigint;
  previousEventHash: string | null; eventHash: string;
  actionCode: string; reasonCode: string | null;
  resourceType: string; resourceId: string;
  resourceVersionBefore: number | null; resourceVersionAfter: number | null;
  resourceLegalEntityId: string | null; resourceBranchId: string | null;
  occurredAt: Date; beforeSnapshot: unknown; afterSnapshot: unknown;
  changedFieldsSnapshot: unknown; changeSetHash: string | null;
  beforeStateHash: string | null; afterStateHash: string | null;
  metadata: unknown; hashAlgorithm: string; canonicalizationVersion: number
}

const eventSelect = {
  eventId: true, tenantId: true, actorUserId: true, actorMembershipId: true,
  actorDeviceId: true, actorKind: true, category: true, outcome: true,
  origin: true, originNodeKey: true, chainKey: true, chainSequence: true,
  previousEventHash: true, eventHash: true, actionCode: true,
  reasonCode: true, resourceType: true, resourceId: true,
  resourceVersionBefore: true, resourceVersionAfter: true,
  resourceLegalEntityId: true, resourceBranchId: true,
  occurredAt: true, beforeSnapshot: true, afterSnapshot: true,
  changedFieldsSnapshot: true, changeSetHash: true,
  beforeStateHash: true, afterStateHash: true, metadata: true,
  hashAlgorithm: true, canonicalizationVersion: true
} as const satisfies Prisma.AuditEventSelect

export async function verifyWarehouseLocalAuditChain(
  tx: Tx, tenantId: string, deviceId: string, maximumEvents = 1_000
): Promise<WarehouseAuditVerification> {
  if (!tenantId || !/^[0-9a-f-]{36}$/i.test(deviceId) ||
      !Number.isSafeInteger(maximumEvents) || maximumEvents < 1 || maximumEvents > 5_000) {
    throw new Error('INVALID_AUDIT_VERIFICATION_SCOPE')
  }
  const originNodeKey = `desktop:${deviceId}`
  const chainKey = `warehouses.data.local.v1:${originNodeKey}`
  const totalEvents = await tx.auditEvent.count({ where: { tenantId, chainKey } })
  const rows: EventRow[] = await tx.auditEvent.findMany({
    where: { tenantId, chainKey }, select: eventSelect,
    orderBy: { chainSequence: 'asc' }, take: maximumEvents + 1
  })
  let previousHash: string | null = null
  let sequence = 0n
  const broken = (event: EventRow, reason: string, checkedEvents: number): WarehouseAuditVerification => ({
    status: 'BROKEN', checkedEvents, totalEvents,
    firstInvalidSequence: event.chainSequence.toString(), reason,
    scope: 'SINGLE_DEVICE_LOCAL_CHAIN'
  })
  const checkRows = rows.slice(0, maximumEvents)
  for (let index = 0; index < checkRows.length; index++) {
    const event = checkRows[index]
    if (event.chainSequence !== sequence + 1n || event.previousEventHash !== previousHash ||
        event.chainKey !== chainKey || event.tenantId !== tenantId ||
        event.originNodeKey !== originNodeKey || event.actorDeviceId !== deviceId) {
      return broken(event, 'CHAIN_ORDER_OR_SCOPE', index)
    }
    if (!event.metadata || typeof event.metadata !== 'object' ||
        Array.isArray(event.metadata)) {
      return broken(event, 'MISSING_METADATA', index)
    }
    const metadata = event.metadata as Record<string, unknown>
    if (metadata.format !== 'warehouses.data.local.v1' ||
        event.hashAlgorithm !== 'SHA-256' || event.canonicalizationVersion !== 1) {
      return broken(event, 'UNSUPPORTED_FORMAT', index)
    }
    try {
      const envelope = {
        ...metadata,
        eventId: event.eventId, tenantId: event.tenantId,
        actorUserId: event.actorUserId,
        actorMembershipId: event.actorMembershipId,
        actorDeviceId: event.actorDeviceId,
        actorKind: event.actorKind, category: event.category,
        outcome: event.outcome, origin: event.origin,
        originNodeKey: event.originNodeKey, chainKey: event.chainKey,
        chainSequence: event.chainSequence.toString(),
        previousEventHash: event.previousEventHash,
        actionCode: event.actionCode, reasonCode: event.reasonCode,
        resourceType: event.resourceType, resourceId: event.resourceId,
        resourceVersionBefore: event.resourceVersionBefore,
        resourceVersionAfter: event.resourceVersionAfter,
        resourceLegalEntityId: event.resourceLegalEntityId,
        resourceBranchId: event.resourceBranchId,
        occurredAt: event.occurredAt.toISOString(),
        beforeSnapshot: event.beforeSnapshot,
        afterSnapshot: event.afterSnapshot,
        changedFieldsSnapshot: event.changedFieldsSnapshot,
        changeSetHash: event.changeSetHash
      }
      if (event.changeSetHash !== sha256(event.changedFieldsSnapshot) ||
          event.beforeStateHash !== (event.beforeSnapshot === null ? null : sha256(event.beforeSnapshot)) ||
          event.afterStateHash !== sha256(event.afterSnapshot) ||
          event.eventHash !== sha256(envelope)) {
        return broken(event, 'HASH_MISMATCH', index)
      }
    } catch {
      return broken(event, 'INVALID_ENVELOPE', index)
    }
    previousHash = event.eventHash
    sequence = event.chainSequence
  }
  return {
    status: totalEvents > maximumEvents ? 'INCOMPLETE' : 'VALID_LOCAL_PREFIX',
    checkedEvents: checkRows.length, totalEvents,
    firstInvalidSequence: null,
    reason: totalEvents > maximumEvents ? 'VERIFICATION_LIMIT_REACHED' : null,
    scope: 'SINGLE_DEVICE_LOCAL_CHAIN'
  }
}
