// src\main\modules\accounting\accounting.rules.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'

function stable(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  throw new Error('INVALID_ACCOUNTING_RULE_AUDIT_VALUE')
}
const digest = (v: unknown): string => createHash('sha256').update(stable(v)).digest('hex')
export async function appendPostingRuleDraftAudit(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, input: { legalEntityId: string; branchId: string | null;
    resourceId: string; ruleSetKey: string; ruleCode: string }): Promise<void> {
  if (!actor.tenantId || !actor.membershipId || !actor.userId || !actor.deviceId ||
      !input.legalEntityId || !input.resourceId || !input.ruleSetKey || !input.ruleCode)
    throw new Error('INVALID_ACCOUNTING_RULE_AUDIT')
  const chainKey = `accounting.data.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const originNodeKey = `desktop:${actor.deviceId}`
  const previousEventHash = previous?.eventHash ?? null
  const afterSnapshot = { version: 1, status: 'DRAFT', ruleSetKey: input.ruleSetKey,
    ruleCode: input.ruleCode, resourceType: 'POSTING_RULE' }
  const changedFieldsSnapshot = { names: ['ruleSetKey','ruleCode','status','version'] }
  const envelope = { eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actionCode: 'POSTING_RULE_DRAFT_CREATE',
    resourceType: 'POSTING_RULE', resourceId: input.resourceId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, chainKey, originNodeKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), after: afterSnapshot, changes: changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: 'POSTING_RULE_DRAFT_CREATE', resourceType: 'POSTING_RULE',
    resourceId: input.resourceId, resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId, resourceVersionBefore: null, resourceVersionAfter: 1,
    beforeSnapshot: Prisma.DbNull, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, afterStateHash: digest(afterSnapshot),
    changeSetHash: digest(changedFieldsSnapshot), containsPersonalData: false,
    containsSensitiveData: false, isFinancialEvent: false, sensitivity: 'INTERNAL',
    retentionClass: 'BUSINESS', redactionPolicyKey: 'accounting.rules.draft.v1',
    payloadRedacted: true, payloadOmitted: false, originNodeKey,
    originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'accounting.data.v1', postingPerformed: false }, occurredAt
  }, select: { id: true } })
}
