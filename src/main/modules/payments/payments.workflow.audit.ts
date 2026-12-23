// src\main\modules\payments\payments.workflow.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
type Tx = Prisma.TransactionClient
export interface PaymentWorkflowAuditInput {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: 'PAYMENT_DISBURSEMENT_DRAFT' | 'PAYMENT_DRAFT_CANCEL' |
    'PAYMENT_ALLOCATION_DRAFT' | 'PARTY_SETTLEMENT_POST' | 'PARTY_SETTLEMENT_ALLOCATE' | 'PARTY_SETTLEMENT_JOURNAL' | 'PARTY_SETTLEMENT_SETUP' | 'PAPER_TRADE_RETURN_POST' | 'PAPER_TRADE_RETURN_CORRECT' | 'PARTY_EVIDENCE_ADD'
  readonly resourceType: 'PAYMENT' | 'PAYMENT_ALLOCATION' | 'JOURNAL_ENTRY' | 'LEDGER_ACCOUNT' | 'PAYMENT_METHOD' | 'PARTY_EVIDENCE'
  readonly resourceId: string
  readonly beforeVersion: number | null
  readonly afterVersion: number
  readonly beforeStatus: string | null
  readonly afterStatus: string
  readonly fields: readonly string[]
  readonly postingFingerprint?: string
}
function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object' && value !== null) return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  throw new Error('INVALID_PAYMENT_WORKFLOW_AUDIT_VALUE')
}
export const paymentWorkflowDigest = (value: unknown): string =>
  createHash('sha256').update(canonical(value)).digest('hex')
export async function appendPaymentWorkflowAudit(tx: Tx, actor: AuthorizedFeatureActor,
  input: PaymentWorkflowAuditInput): Promise<void> {
  if (!actor.tenantId || !actor.userId || !actor.membershipId || !actor.deviceId ||
    !input.legalEntityId || !input.branchId || !input.resourceId ||
    !Number.isSafeInteger(input.afterVersion) || input.afterVersion < 1 ||
    (input.beforeVersion === null ? input.afterVersion !== 1 || input.beforeStatus !== null :
      !Number.isSafeInteger(input.beforeVersion) || input.afterVersion !== input.beforeVersion + 1) ||
    input.fields.length < 1 || input.fields.length > 24 ||
    input.fields.some(f => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(f))) {
    throw new Error('INVALID_PAYMENT_WORKFLOW_AUDIT_CONTEXT')
  }
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `payments.data.v1:${originNodeKey}`
  const last = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('PAYMENT_AUDIT_SEQUENCE_EXHAUSTED')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const before = input.beforeVersion === null ? null :
    { version: input.beforeVersion, status: input.beforeStatus }
  const after = { version: input.afterVersion, status: input.afterStatus, ...(input.postingFingerprint?{postingFingerprint:input.postingFingerprint}:{}) }
  const changes = { names: [...new Set(input.fields)].sort() }
  const previousEventHash = last?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: input.actionCode, resourceType: input.resourceType,
    resourceId: input.resourceId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    chainKey, originNodeKey, chainSequence: chainSequence.toString(), previousEventHash,
    occurredAt: occurredAt.toISOString(), before, after, changes }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.actionCode, resourceType: input.resourceType, resourceId: input.resourceId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: input.beforeVersion, resourceVersionAfter: input.afterVersion,
    beforeSnapshot: before === null ? Prisma.DbNull : before, afterSnapshot: after,
    changedFieldsSnapshot: changes, hasFieldChanges: true,
    beforeStateHash: before === null ? null : paymentWorkflowDigest(before), afterStateHash: paymentWorkflowDigest(after),
    changeSetHash: paymentWorkflowDigest(changes), containsPersonalData: false, containsSensitiveData: false,
    isFinancialEvent: true, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'payments.state-only.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash, eventHash: paymentWorkflowDigest(envelope),
    hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { format: 'payments.data.v1', postingPerformed: input.actionCode!=='PARTY_EVIDENCE_ADD' && Boolean(input.postingFingerprint) }, occurredAt
  }, select: { id: true } })
}
