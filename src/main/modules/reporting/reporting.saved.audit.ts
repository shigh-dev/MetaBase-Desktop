// src\main\modules\reporting\reporting.saved.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { ReportingDraftSource } from '../../../shared/contracts/reporting/saved-reports'

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
export async function appendSavedReportDraftAudit(
  tx: Prisma.TransactionClient, actor: AuthorizedFeatureActor,
  input: { readonly legalEntityId: string; readonly branchId: string;
    readonly reportId: string; readonly dataSource: ReportingDraftSource }
): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
      !input.legalEntityId || !input.branchId || !input.reportId)
    throw new Error('INVALID_REPORTING_AUDIT_CONTEXT')
  const chainKey = `reporting.data.v1:desktop:${actor.deviceId}`
  const last = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const sequence = (last?.chainSequence ?? 0n) + 1n
  if (sequence > 9223372036854775807n) throw new Error('REPORTING_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const originNodeKey = `desktop:${actor.deviceId}`
  const after = { version: 1, status: 'DRAFT', visibility: 'PRIVATE',
    dataSource: input.dataSource, executionEnabled: false }
  const changed = { names: ['dataSource', 'status', 'visibility', 'version'] }
  const previousEventHash = last?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    chainKey, originNodeKey, sequence: sequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), resourceId: input.reportId,
    actionCode: 'SAVED_REPORT_DRAFT_CREATE', after, changed }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: 'SAVED_REPORT_DRAFT_CREATE', resourceType: 'SAVED_REPORT',
    resourceId: input.reportId, resourceLegalEntityId: input.legalEntityId,
    resourceBranchId: input.branchId, resourceVersionBefore: null,
    resourceVersionAfter: 1, beforeSnapshot: Prisma.DbNull, afterSnapshot: after,
    changedFieldsSnapshot: changed, hasFieldChanges: true,
    afterStateHash: digest(after), changeSetHash: digest(changed),
    containsPersonalData: false, containsSensitiveData: false, isFinancialEvent: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'reporting.saved.draft.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence: sequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'reporting.data.v1', reportExecutionPerformed: false }, occurredAt
  }, select: { id: true } })
}
