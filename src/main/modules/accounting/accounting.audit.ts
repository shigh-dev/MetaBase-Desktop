// src\main\modules\accounting\accounting.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
export interface AccountingAuditInput {
  readonly legalEntityId: string
  readonly branchId?: string
  readonly actionCode: 'LEDGER_ACCOUNT_DRAFT' | 'ACCOUNTING_PERIOD_PLAN' | 'JOURNAL_DRAFT_CREATE'
  readonly resourceType: 'LEDGER_ACCOUNT' | 'ACCOUNTING_PERIOD' | 'JOURNAL_ENTRY'
  readonly resourceId: string
  readonly afterVersion: number
  readonly fields: readonly string[]
}
function stable(v: unknown): string {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' ||
    (typeof v === 'number' && Number.isFinite(v))) return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (typeof v === 'object') return `{${Object.entries(v as Record<string, unknown>)
    .filter(([, value]) => value !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${JSON.stringify(key)}:${stable(value)}`).join(',')}}`
  throw new Error('INVALID_ACCOUNTING_AUDIT_VALUE')
}
function hash(v: unknown): string {
  return createHash('sha256').update(stable(v)).digest('hex')
}
export async function appendAccountingAudit(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, input: AccountingAuditInput): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.resourceId || input.afterVersion !== 1 ||
    input.fields.length < 1 || input.fields.length > 20 ||
    input.fields.some(f => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(f))) {
    throw new Error('INVALID_ACCOUNTING_AUDIT')
  }
  const chainKey = `accounting.data.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('ACCOUNTING_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const afterSnapshot = { version: 1, status: 'DRAFT', resourceType: input.resourceType }
  const actualAfter = input.resourceType === 'ACCOUNTING_PERIOD'
    ? { ...afterSnapshot, status: 'PLANNED' } : afterSnapshot
  const changedFieldsSnapshot = { names: [...new Set(input.fields)].sort() }
  const originNodeKey = `desktop:${actor.deviceId}`
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId ?? null, actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.resourceId, actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), after: actualAfter, changes: changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId ?? null,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.resourceId, resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId ?? null,
    resourceVersionBefore: null, resourceVersionAfter: 1,
    beforeSnapshot: Prisma.DbNull, afterSnapshot: actualAfter,
    changedFieldsSnapshot, hasFieldChanges: true,
    afterStateHash: hash(actualAfter), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false,
    isFinancialEvent: input.resourceType === 'JOURNAL_ENTRY',
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'accounting.draft.v1', payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash, eventHash: hash(envelope),
    hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'accounting.data.v1', postingPerformed: false }, occurredAt
  }, select: { id: true } })
}
