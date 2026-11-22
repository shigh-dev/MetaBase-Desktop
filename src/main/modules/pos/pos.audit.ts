// src\main\modules\pos\pos.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { PosActor } from './pos.access'

type Tx = Prisma.TransactionClient

export interface PosAuditInput {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: 'POS_TERMINAL_CREATE' | 'POS_TERMINAL_UPDATE' |
    'POS_TERMINAL_STATUS' | 'POS_SESSION_OPEN' | 'POS_SESSION_SUSPEND' | 'POS_SESSION_RESUME'
  readonly resourceType: 'POS_TERMINAL' | 'POS_SESSION'
  readonly resourceId: string
  readonly beforeVersion: number | null
  readonly afterVersion: number
  readonly beforeStatus: string | null
  readonly afterStatus: string
  readonly fields: readonly string[]
}

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, item]) => `${JSON.stringify(k)}:${canonical(item)}`).join(',')}}`
  throw new Error('INVALID_POS_AUDIT_VALUE')
}
function digest(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex')
}

export async function appendPosAudit(tx: Tx, actor: PosActor, input: PosAuditInput): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.branchId || !input.resourceId ||
    !Number.isSafeInteger(input.afterVersion) || input.afterVersion < 1 ||
    (input.beforeVersion === null ? input.afterVersion !== 1 || input.beforeStatus !== null :
      !Number.isSafeInteger(input.beforeVersion) || input.afterVersion !== input.beforeVersion + 1) ||
    input.fields.length < 1 || input.fields.length > 30 ||
    input.fields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))) {
    throw new Error('INVALID_POS_AUDIT_CONTEXT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `pos.data.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('POS_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const before = input.beforeVersion === null ? null :
    { version: input.beforeVersion, status: input.beforeStatus }
  const after = { version: input.afterVersion, status: input.afterStatus }
  const changes = { names: [...new Set(input.fields)].sort() }
  const changeSetHash = digest(changes)
  const previousEventHash = previous?.eventHash ?? null
  const envelope = {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actionCode: input.actionCode,
    resourceType: input.resourceType, resourceId: input.resourceId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), before, after, changes
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.resourceId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: input.beforeVersion,
    resourceVersionAfter: input.afterVersion,
    beforeSnapshot: before === null ? Prisma.DbNull : before,
    afterSnapshot: after, changedFieldsSnapshot: changes,
    hasFieldChanges: true,
    beforeStateHash: before === null ? null : digest(before),
    afterStateHash: digest(after), changeSetHash,
    containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'pos.state-only.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1,
    metadata: { format: 'pos.data.v1' }, occurredAt
  }, select: { id: true } })
}
