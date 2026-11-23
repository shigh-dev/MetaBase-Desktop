// src\main\modules\accounting\accounting.lifecycle.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'

export interface AccountingLifecycleAuditInput {
  readonly legalEntityId: string
  readonly actionCode: 'LEDGER_ACCOUNT_ACTIVATE' | 'LEDGER_ACCOUNT_DEACTIVATE' | 'ACCOUNTING_PERIOD_OPEN_READ_ONLY'
  readonly resourceType: 'LEDGER_ACCOUNT' | 'ACCOUNTING_PERIOD'
  readonly resourceId: string
  readonly beforeStatus: string
  readonly afterStatus: string
  readonly beforeVersion: number
  readonly afterVersion: number
}

function stable(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => `${JSON.stringify(key)}:${stable(v)}`).join(',')}}`
  throw new Error('INVALID_ACCOUNTING_AUDIT_VALUE')
}

const digest = (value: unknown): string => createHash('sha256').update(stable(value)).digest('hex')

export async function appendAccountingLifecycleAudit(
  tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor,
  input: AccountingLifecycleAuditInput
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
      !input.legalEntityId || !input.resourceId ||
      !Number.isSafeInteger(input.beforeVersion) || input.beforeVersion < 1 ||
      input.afterVersion !== input.beforeVersion + 1 ||
      input.beforeStatus === input.afterStatus) throw new Error('INVALID_ACCOUNTING_LIFECYCLE_AUDIT')
  const chainKey = `accounting.data.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' },
    select: { chainSequence: true, eventHash: true }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('ACCOUNTING_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const beforeSnapshot = { status: input.beforeStatus, version: input.beforeVersion,
    resourceType: input.resourceType }
  const afterSnapshot = { status: input.afterStatus, version: input.afterVersion,
    resourceType: input.resourceType }
  const changedFieldsSnapshot = { names: ['status', 'version'] }
  const previousEventHash = previous?.eventHash ?? null
  const originNodeKey = `desktop:${actor.deviceId}`
  const envelope = {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: null,
    actionCode: input.actionCode, resourceType: input.resourceType, resourceId: input.resourceId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), after: afterSnapshot, changes: changedFieldsSnapshot
  }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER', category: 'BUSINESS_OPERATION',
    outcome: 'SUCCESS', origin: 'DESKTOP', actionCode: input.actionCode,
    resourceType: input.resourceType, resourceId: input.resourceId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: null,
    resourceVersionBefore: input.beforeVersion, resourceVersionAfter: input.afterVersion,
    beforeSnapshot, afterSnapshot, changedFieldsSnapshot, hasFieldChanges: true,
    beforeStateHash: digest(beforeSnapshot), afterStateHash: digest(afterSnapshot),
    changeSetHash: digest(changedFieldsSnapshot), containsPersonalData: false,
    containsSensitiveData: false, isFinancialEvent: false, sensitivity: 'INTERNAL',
    retentionClass: 'BUSINESS', redactionPolicyKey: 'accounting.lifecycle.v1',
    payloadRedacted: true, payloadOmitted: false, originNodeKey,
    originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'accounting.data.v1', postingPerformed: false }, occurredAt
  }, select: { id: true } })
}
