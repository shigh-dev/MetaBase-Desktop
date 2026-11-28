// src/main/modules/inventory/inventory.documents.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'

import type {
  AuthorizedInventoryActor
} from './inventory.permission-definitions'

export interface InventoryDocumentAuditInput {
  readonly legalEntityId: string
  readonly branchId: string
  readonly actionCode: string

  readonly resourceType:
    | 'STOCK_COUNT'
    | 'STOCK_COUNT_LINE'
    | 'STOCK_ADJUSTMENT'
    | 'APPROVAL_REQUEST'
    | 'LEGAL_ENTITY_SETTINGS'

  readonly before: {
    readonly id: string
    readonly version: number
    readonly status: string
  } | null

  readonly after: {
    readonly id: string
    readonly version: number
    readonly status: string
  }

  readonly fields: readonly string[]
}

function canonical(value: unknown): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (
      typeof value === 'number' &&
      Number.isFinite(value)
    )
  ) return JSON.stringify(value)

  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`
  }

  if (typeof value === 'object') {
    return `{${Object.entries(
      value as Record<string, unknown>
    )
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([key, item]) =>
          `${JSON.stringify(key)}:${canonical(item)}`
      )
      .join(',')}}`
  }

  throw new Error('INVALID_AUDIT_VALUE')
}

const digest = (value: unknown): string =>
  createHash('sha256')
    .update(canonical(value), 'utf8')
    .digest('hex')

export async function appendInventoryDocumentAudit(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  entry: InventoryDocumentAuditInput
): Promise<void> {
  if (
    !actor.userId ||
    !actor.membershipId ||
    !actor.deviceId ||
    !entry.legalEntityId ||
    !entry.branchId ||
    !entry.after.id ||
    !/^[A-Z_]{3,64}$/.test(entry.actionCode) ||
    entry.fields.length < 1 ||
    entry.fields.length > 64 ||
    entry.fields.some(
      field =>
        !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field)
    ) ||
    (
      entry.before !== null &&
      (
        entry.before.id !== entry.after.id ||
        entry.after.version !== entry.before.version + 1
      )
    ) ||
    (
      entry.before === null &&
      entry.after.version !== 1
    )
  ) {
    throw new Error('INVALID_INVENTORY_DOCUMENT_AUDIT')
  }

  const originNodeKey =
    `desktop:${actor.deviceId}`

  const chainKey =
    `inventory.documents.local.v1:${originNodeKey}`

  const prior = await tx.auditEvent.findFirst({
    where: {
      tenantId: actor.tenantId,
      chainKey
    },

    orderBy: {
      chainSequence: 'desc'
    },

    select: {
      chainSequence: true,
      eventHash: true
    }
  })

  const chainSequence =
    (prior?.chainSequence ?? 0n) + 1n

  if (
    chainSequence > 9_223_372_036_854_775_807n
  ) {
    throw new Error('AUDIT_SEQUENCE_EXHAUSTED')
  }

  const eventId = randomUUID()
  const occurredAt = new Date()

  const beforeSnapshot = entry.before
    ? {
        version: entry.before.version,
        status: entry.before.status
      }
    : null

  const afterSnapshot = {
    version: entry.after.version,
    status: entry.after.status
  }

  const changedFieldsSnapshot = {
    names: [...new Set(entry.fields)].sort()
  }

  const changeSetHash =
    digest(changedFieldsSnapshot)

  const metadata = {
    format: 'inventory.documents.local.v1'
  }

  const envelope = {
    ...metadata,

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

    chainSequence:
      chainSequence.toString(),

    previousEventHash:
      prior?.eventHash ?? null,

    actionCode: entry.actionCode,
    reasonCode: null,

    resourceType: entry.resourceType,
    resourceId: entry.after.id,

    resourceVersionBefore:
      entry.before?.version ?? null,

    resourceVersionAfter:
      entry.after.version,

    resourceLegalEntityId:
      entry.legalEntityId,

    resourceBranchId:
      entry.branchId,

    occurredAt:
      occurredAt.toISOString(),

    beforeSnapshot,
    afterSnapshot,
    changedFieldsSnapshot,
    changeSetHash
  }

  await tx.auditEvent.create({
    data: {
      eventId,

      tenantId: actor.tenantId,
      legalEntityId: entry.legalEntityId,
      branchId: entry.branchId,

      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
      actorDeviceId: actor.deviceId,
      actorKind: 'USER',

      category: 'DATA_CHANGE',
      outcome: 'SUCCESS',
      origin: 'DESKTOP',

      actionCode: entry.actionCode,
      reasonCode: null,

      resourceType: entry.resourceType,
      resourceId: entry.after.id,

      resourceVersionBefore:
        entry.before?.version ?? null,

      resourceVersionAfter:
        entry.after.version,

      resourceLegalEntityId:
        entry.legalEntityId,

      resourceBranchId:
        entry.branchId,

      ...(beforeSnapshot === null
        ? {}
        : {
            beforeSnapshot
          }),

      afterSnapshot,
      changedFieldsSnapshot,

      beforeStateHash:
        beforeSnapshot === null
          ? null
          : digest(beforeSnapshot),

      afterStateHash:
        digest(afterSnapshot),

      changeSetHash,

      containsPersonalData: false,
      containsSensitiveData: false,

      sensitivity: 'CONFIDENTIAL',
      retentionClass: 'BUSINESS',

      redactionPolicyKey:
        'inventory.documents.status-only.v1',

      payloadRedacted: true,
      payloadOmitted: false,

      originNodeKey,
      originDeviceId: actor.deviceId,

      chainKey,
      chainSequence,

      previousEventHash:
        prior?.eventHash ?? null,

      eventHash:
        digest(envelope),

      hashAlgorithm: 'SHA-256',
      canonicalizationVersion: 1,

      metadata,
      occurredAt
    },
    select: {
      id: true
    }
  })
}