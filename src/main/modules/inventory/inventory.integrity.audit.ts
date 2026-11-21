import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'

/** Internal only. Local device chain may include other branches; never expose via branch RPC. */
export interface InventoryTransferAuditVerification {
  readonly complete: boolean
  readonly valid: boolean
  readonly scanned: number
  readonly reason: 'OK' | 'TRUNCATED' | 'CHAIN_GAP' | 'HASH_MISMATCH'
}
function canonical(x: unknown): string {
  if (x === null || typeof x === 'string' || typeof x === 'boolean' ||
    typeof x === 'number' && Number.isFinite(x)) return JSON.stringify(x)
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`
  if (typeof x === 'object') return `{${Object.entries(x as Record<string, unknown>)
    .filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  throw new Error('INVALID_AUDIT_VALUE')
}
const digest = (x: unknown): string => createHash('sha256').update(canonical(x)).digest('hex')

export async function verifyLocalInventoryTransferAuditChain(
  tx: Prisma.TransactionClient, tenantId: string, deviceId: string,
  maxEvents: number
): Promise<InventoryTransferAuditVerification> {
  if (!tenantId || !/^[0-9a-zA-Z._:-]{1,180}$/.test(deviceId) ||
    !Number.isInteger(maxEvents) || maxEvents < 1 || maxEvents > 5000) {
    throw new Error('INVALID_AUDIT_VERIFICATION')
  }
  const originNodeKey = `desktop:${deviceId}`
  const chainKey = `inventory.transfers.local.v1:${originNodeKey}`
  const rows = await tx.auditEvent.findMany({ where: { tenantId, chainKey },
    orderBy: { chainSequence: 'asc' }, take: maxEvents + 1,
    select: { eventId: true, tenantId: true, actorUserId: true,
      actorMembershipId: true, actorDeviceId: true, actorKind: true,
      category: true, outcome: true, origin: true, originNodeKey: true,
      chainKey: true, chainSequence: true, previousEventHash: true,
      eventHash: true, actionCode: true, reasonCode: true, resourceType: true,
      resourceId: true, resourceVersionBefore: true, resourceVersionAfter: true,
      resourceLegalEntityId: true, resourceBranchId: true, occurredAt: true,
      beforeSnapshot: true, afterSnapshot: true, changedFieldsSnapshot: true,
      changeSetHash: true, beforeStateHash: true, afterStateHash: true,
      metadata: true } })
  if (rows.length > maxEvents) return { complete: false, valid: false,
    scanned: maxEvents, reason: 'TRUNCATED' }
  let lastHash: string | null = null
  let seq = 0n
  for (const row of rows) {
    seq++
    if (row.chainSequence !== seq || row.previousEventHash !== lastHash) {
      return { complete: true, valid: false, scanned: Number(seq), reason: 'CHAIN_GAP' }
    }
    const beforeState = row.beforeSnapshot === null ? null : digest(row.beforeSnapshot)
    if (row.beforeStateHash !== beforeState ||
      row.afterStateHash !== digest(row.afterSnapshot) ||
      row.changeSetHash !== digest(row.changedFieldsSnapshot)) {
      return { complete: true, valid: false, scanned: Number(seq), reason: 'HASH_MISMATCH' }
    }
    const envelope = {
      ...(row.metadata as Record<string, unknown>),
      eventId: row.eventId, tenantId: row.tenantId,
      actorUserId: row.actorUserId, actorMembershipId: row.actorMembershipId,
      actorDeviceId: row.actorDeviceId, actorKind: row.actorKind,
      category: row.category, outcome: row.outcome, origin: row.origin,
      originNodeKey: row.originNodeKey, chainKey: row.chainKey,
      chainSequence: row.chainSequence.toString(),
      previousEventHash: row.previousEventHash,
      actionCode: row.actionCode, reasonCode: row.reasonCode,
      resourceType: row.resourceType, resourceId: row.resourceId,
      resourceVersionBefore: row.resourceVersionBefore,
      resourceVersionAfter: row.resourceVersionAfter,
      resourceLegalEntityId: row.resourceLegalEntityId,
      resourceBranchId: row.resourceBranchId,
      occurredAt: row.occurredAt.toISOString(),
      beforeSnapshot: row.beforeSnapshot, afterSnapshot: row.afterSnapshot,
      changedFieldsSnapshot: row.changedFieldsSnapshot,
      changeSetHash: row.changeSetHash
    }
    if (digest(envelope) !== row.eventHash) {
      return { complete: true, valid: false, scanned: Number(seq), reason: 'HASH_MISMATCH' }
    }
    lastHash = row.eventHash
  }
  return { complete: true, valid: true, scanned: rows.length, reason: 'OK' }
}
