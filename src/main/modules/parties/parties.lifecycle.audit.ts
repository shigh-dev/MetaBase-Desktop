import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PartiesActor } from './parties.permissions'

type Transaction = Prisma.TransactionClient

type ActionCode =
  | 'PARTY_VERIFICATION_REQUEST'
  | 'PARTY_VERIFICATION_VERIFY'
  | 'PARTY_VERIFICATION_REJECT'
  | 'PARTY_VERIFICATION_EXPIRE'
  | 'PARTY_ARCHIVE'
  | 'PARTY_MERGE_SOURCE'
  | 'PARTY_MERGE_TARGET'

type VerificationStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED'

type PartyStatus = 'DRAFT' | 'ACTIVE' | 'ON_HOLD' | 'BLOCKED' | 'INACTIVE' | 'MERGED' | 'ARCHIVED'

interface AuditSubject {
  readonly id: string
  readonly tenantId: string
  readonly version: number
  readonly status: PartyStatus
  readonly verificationStatus: VerificationStatus
  readonly verificationReference: string | null
  readonly mergedIntoPartyId: string | null
  readonly mergedAt: Date | null
  readonly archivedAt: Date | null
}

interface AppendPartyLifecycleAuditInput {
  readonly actionCode: ActionCode
  readonly before: AuditSubject
  readonly after: AuditSubject
  readonly reasonCode?: string
  readonly relatedPartyId?: string
}

function canonical(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter((entry) => entry[1] !== undefined)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  }
  throw new Error('Unsupported audit canonicalization value')
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function state(subject: AuditSubject) {
  return {
    version: subject.version,
    status: subject.status,
    verificationStatus: subject.verificationStatus,
    verificationReferenceHash: subject.verificationReference === null
      ? null : sha256(subject.verificationReference),
    mergedIntoPartyId: subject.mergedIntoPartyId,
    mergedAt: subject.mergedAt?.toISOString() ?? null,
    archivedAt: subject.archivedAt?.toISOString() ?? null
  }
}

function changes(before: ReturnType<typeof state>, after: ReturnType<typeof state>) {
  const changed: Record<string, { before: string | number | null; after: string | number | null }> = {}
  for (const field of Object.keys(before) as Array<keyof typeof before>) {
    if (before[field] === after[field]) continue
    changed[field] = { before: before[field], after: after[field] }
  }
  if (Object.keys(changed).length === 0) throw new Error('Lifecycle audit requires changed state')
  return changed
}

export async function appendPartyLifecycleAudit(
  tx: Transaction,
  actor: PartiesActor,
  input: AppendPartyLifecycleAuditInput
): Promise<void> {
  if (input.before.id !== input.after.id || input.before.tenantId !== actor.tenantId ||
      input.after.tenantId !== actor.tenantId || input.after.version !== input.before.version + 1 ||
      !actor.deviceId || !actor.userId || !actor.membershipId) {
    throw new Error('Invalid party lifecycle audit context')
  }

  const beforeSnapshot = state(input.before)
  const afterSnapshot = state(input.after)
  const changedFieldsSnapshot = changes(beforeSnapshot, afterSnapshot)
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `parties.lifecycle.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('Audit chain sequence exhausted')

  const eventId = randomUUID()
  const occurredAt = new Date()
  const previousEventHash = previous?.eventHash ?? null
  const reasonCode = input.reasonCode ?? null
  const relatedPartyId = input.relatedPartyId ?? null
  const metadata = {
    format: 'parties.lifecycle.local.v1',
    relatedPartyId
  }
  const changeSetHash = sha256(canonical(changedFieldsSnapshot))
  const envelope = {
    format: metadata.format,
    eventId,
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId,
    actorKind: 'USER',
    category: 'DATA_CHANGE',
    outcome: 'SUCCESS',
    origin: 'DESKTOP',
    originNodeKey,
    chainKey,
    chainSequence: chainSequence.toString(),
    previousEventHash,
    actionCode: input.actionCode,
    reasonCode,
    resourceType: 'PARTY',
    resourceId: input.after.id,
    resourceVersionBefore: input.before.version,
    resourceVersionAfter: input.after.version,
    occurredAt: occurredAt.toISOString(),
    beforeSnapshot,
    afterSnapshot,
    changedFieldsSnapshot,
    changeSetHash,
    metadata
  }
  const eventHash = sha256(canonical(envelope))
  await tx.auditEvent.create({
    data: {
      eventId,
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
      actorDeviceId: actor.deviceId,
      actorKind: 'USER',
      category: 'DATA_CHANGE',
      outcome: 'SUCCESS',
      origin: 'DESKTOP',
      actionCode: input.actionCode,
      reasonCode,
      resourceType: 'PARTY',
      resourceId: input.after.id,
      resourceVersionBefore: input.before.version,
      resourceVersionAfter: input.after.version,
      beforeSnapshot,
      afterSnapshot,
      changedFieldsSnapshot,
      hasFieldChanges: true,
      beforeStateHash: sha256(canonical(beforeSnapshot)),
      afterStateHash: sha256(canonical(afterSnapshot)),
      changeSetHash,
      containsPersonalData: true,
      containsSensitiveData: true,
      sensitivity: 'CONFIDENTIAL',
      retentionClass: 'BUSINESS',
      redactionPolicyKey: 'parties.lifecycle.status-only.v1',
      payloadRedacted: true,
      payloadOmitted: false,
      originNodeKey,
      originDeviceId: actor.deviceId,
      chainKey,
      chainSequence,
      previousEventHash,
      eventHash,
      hashAlgorithm: 'SHA-256',
      canonicalizationVersion: 1,
      metadata,
      occurredAt
    },
    select: { id: true }
  })
}

type MutationActionCode =
  | 'PARTY_CREATE' | 'PARTY_UPDATE' | 'PARTY_STATUS_CHANGE' | 'PARTY_DELETE'
  | 'PARTY_CONTACT_CREATE' | 'PARTY_CONTACT_UPDATE' | 'PARTY_CONTACT_STATUS_CHANGE'
  | 'PARTY_CONTACT_DEFAULT_CLEARED'
  | 'PARTY_ADDRESS_CREATE' | 'PARTY_ADDRESS_UPDATE' | 'PARTY_ADDRESS_STATUS_CHANGE'
  | 'PARTY_ADDRESS_DEFAULT_CLEARED'
  | 'PARTY_ROLE_CREATE' | 'PARTY_ROLE_UPDATE' | 'PARTY_ROLE_STATUS_CHANGE'
  | 'PARTY_RELATIONSHIP_CREATE' | 'PARTY_RELATIONSHIP_UPDATE' | 'PARTY_RELATIONSHIP_STATUS_CHANGE'
  | 'PARTY_ACCOUNT_CREATE' | 'PARTY_ACCOUNT_UPDATE' | 'PARTY_ACCOUNT_STATUS_CHANGE'
  | 'PARTY_CREDIT_TERM_CREATE' | 'PARTY_CREDIT_TERM_UPDATE' | 'PARTY_CREDIT_TERM_STATUS_CHANGE'

type MutationResourceType =
  | 'PARTY' | 'PARTY_CONTACT' | 'PARTY_ADDRESS' | 'PARTY_ROLE'
  | 'PARTY_RELATIONSHIP' | 'PARTY_ACCOUNT' | 'PARTY_CREDIT_TERM'

type AuditMutationState = {
  readonly id: string
  readonly tenantId: string
  readonly version: number
  readonly status: string
}

type PartyDataAuditInput = {
  readonly actionCode: MutationActionCode
  readonly resourceType: MutationResourceType
  readonly before: AuditMutationState | null
  readonly after: AuditMutationState
  readonly changedFields: readonly string[]
  readonly partyId?: string
  readonly legalEntityId?: string
}

export async function appendPartyDataAudit(
  tx: Transaction,
  actor: PartiesActor,
  input: PartyDataAuditInput
): Promise<void> {
  const { before, after } = input
  if (!actor.userId || !actor.membershipId || !actor.deviceId || !actor.tenantId ||
      after.tenantId !== actor.tenantId || (before !== null &&
        (before.tenantId !== actor.tenantId || before.id !== after.id ||
          after.version !== before.version + 1)) ||
      (before === null && (!Number.isSafeInteger(after.version) || after.version < 1)) ||
      !Number.isSafeInteger(after.version) || after.version < 1 ||
      (before !== null && (!Number.isSafeInteger(before.version) || before.version < 1)) ||
      (input.resourceType !== 'PARTY' && !input.partyId) ||
      (input.resourceType === 'PARTY' && input.partyId !== undefined && input.partyId !== after.id) ||
      !input.changedFields.length || input.changedFields.length > 80) {
    throw new Error('Invalid party data audit context')
  }

  const fields = [...new Set(input.changedFields)]
  if (fields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))) {
    throw new Error('Invalid party audit field name')
  }
  fields.sort()

  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `parties.data.local.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true },
    orderBy: { chainSequence: 'desc' }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) {
    throw new Error('Party audit sequence exhausted')
  }

  const beforeSnapshot = before ? { version: before.version, status: before.status } : null
  const afterSnapshot = { version: after.version, status: after.status }
  const changedFieldsSnapshot = {
    names: fields,
    beforeVersion: before?.version ?? null,
    afterVersion: after.version
  }
  const metadata = {
    format: 'parties.data.local.v1',
    partyId: input.resourceType === 'PARTY' ? after.id : input.partyId ?? null
  }
  const occurredAt = new Date()
  const eventId = randomUUID()
  const previousEventHash = previous?.eventHash ?? null
  const changeSetHash = sha256(canonical(changedFieldsSnapshot))
  const envelope = {
    format: metadata.format,
    eventId,
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId,
    actorKind: 'USER',
    category: 'DATA_CHANGE',
    outcome: 'SUCCESS',
    origin: 'DESKTOP',
    originNodeKey,
    chainKey,
    chainSequence: chainSequence.toString(),
    previousEventHash,
    actionCode: input.actionCode,
    resourceType: input.resourceType,
    resourceId: after.id,
    resourceVersionBefore: before?.version ?? null,
    resourceVersionAfter: after.version,
    resourceLegalEntityId: input.legalEntityId ?? null,
    occurredAt: occurredAt.toISOString(),
    beforeSnapshot,
    afterSnapshot,
    changedFieldsSnapshot,
    changeSetHash,
    metadata
  }
  const eventHash = sha256(canonical(envelope))
  await tx.auditEvent.create({
    data: {
      eventId,
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
      actorDeviceId: actor.deviceId,
      actorKind: 'USER',
      category: 'DATA_CHANGE',
      outcome: 'SUCCESS',
      origin: 'DESKTOP',
      actionCode: input.actionCode,
      resourceType: input.resourceType,
      resourceId: after.id,
      resourceVersionBefore: before?.version ?? null,
      resourceVersionAfter: after.version,
      ...(input.legalEntityId ? { resourceLegalEntityId: input.legalEntityId } : {}),
      ...(beforeSnapshot ? {
        beforeSnapshot,
        beforeStateHash: sha256(canonical(beforeSnapshot))
      } : {}),
      afterSnapshot,
      afterStateHash: sha256(canonical(afterSnapshot)),
      changedFieldsSnapshot,
      hasFieldChanges: true,
      changeSetHash,
      containsPersonalData: true,
      containsSensitiveData: true,
      sensitivity: 'CONFIDENTIAL',
      retentionClass: 'BUSINESS',
      redactionPolicyKey: 'parties.status-fields-only.v1',
      payloadRedacted: true,
      payloadOmitted: false,
      originNodeKey,
      originDeviceId: actor.deviceId,
      chainKey,
      chainSequence,
      previousEventHash,
      eventHash,
      hashAlgorithm: 'SHA-256',
      canonicalizationVersion: 1,
      metadata,
      occurredAt
    },
    select: { id: true }
  })
}
