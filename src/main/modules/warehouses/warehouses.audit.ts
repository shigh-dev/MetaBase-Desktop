// src/main/modules/warehouses/warehouses.audit.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { WarehouseActor } from './warehouses.permission-definitions'

type Transaction = Prisma.TransactionClient

export type WarehouseAuditResource =
  'WAREHOUSE' | 'STORAGE_LOCATION' | 'STORAGE_BIN' | 'LEGAL_ENTITY_SETTINGS'

export type WarehouseAuditAction =
  | 'WAREHOUSE_CREATE'
  | 'WAREHOUSE_UPDATE'
  | 'WAREHOUSE_STATUS'
  | 'WAREHOUSE_DEFAULT_CLEARED'
  | 'WAREHOUSE_CENTRAL_SET'
  | 'STORAGE_LOCATION_CREATE'
  | 'STORAGE_LOCATION_UPDATE'
  | 'STORAGE_LOCATION_STATUS'
  | 'STORAGE_LOCATION_DEFAULT_CLEARED'
  | 'STORAGE_BIN_CREATE'
  | 'STORAGE_BIN_UPDATE'
  | 'STORAGE_BIN_STATUS'
  | 'STORAGE_BIN_DEFAULT_CLEARED'

export interface WarehouseAuditSubject {
  readonly id: string
  readonly tenantId: string
  readonly version: number
  readonly status: string
  readonly centralWarehouseId?: string | null
}

export interface WarehouseAuditInput {
  readonly resourceType: WarehouseAuditResource
  readonly actionCode: WarehouseAuditAction
  readonly before: WarehouseAuditSubject | null
  readonly after: WarehouseAuditSubject
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId?: string
  readonly storageLocationId?: string
  readonly changedFields: readonly string[]
  readonly reasonCode?: string | null
}

function canonical(value: unknown): string {
  if (value === null) return 'null'

  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)

  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)

  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))

    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`
  }

  throw new Error('INVALID_WAREHOUSE_AUDIT_VALUE')
}

const hash = (value: unknown): string =>
  createHash('sha256').update(canonical(value), 'utf8').digest('hex')

export async function appendWarehouseAudit(
  tx: Transaction,
  actor: WarehouseActor,
  input: WarehouseAuditInput
): Promise<void> {
  const { before, after } = input

  if (
    !actor.tenantId ||
    !actor.userId ||
    !actor.membershipId ||
    !actor.deviceId ||
    !input.legalEntityId ||
    !input.branchId ||
    after.tenantId !== actor.tenantId ||
    !after.id ||
    !Number.isSafeInteger(after.version) ||
    after.version < 1 ||
    (before !== null &&
      (before.tenantId !== after.tenantId ||
        before.id !== after.id ||
        !Number.isSafeInteger(before.version) ||
        after.version !== before.version + 1)) ||
    (before === null && after.version !== 1) ||
    ((input.resourceType === 'STORAGE_LOCATION' || input.resourceType === 'STORAGE_BIN') &&
      !input.warehouseId) ||
    (input.resourceType === 'WAREHOUSE' &&
      input.warehouseId !== undefined &&
      input.warehouseId !== after.id) ||
    (input.resourceType === 'STORAGE_BIN' && !input.storageLocationId)
  ) {
    throw new Error('INVALID_WAREHOUSE_AUDIT_CONTEXT')
  }

  const changedFields = [...new Set(input.changedFields)].sort()

  if (
    changedFields.length === 0 ||
    changedFields.length > 80 ||
    changedFields.some((field) => !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(field))
  ) {
    throw new Error('INVALID_WAREHOUSE_AUDIT_FIELDS')
  }

  const originNodeKey = `desktop:${actor.deviceId}`

  const chainKey = `warehouses.data.local.v1:${originNodeKey}`

  const previous = await tx.auditEvent.findFirst({
    where: {
      tenantId: actor.tenantId,
      chainKey
    },
    select: {
      chainSequence: true,
      eventHash: true
    },
    orderBy: {
      chainSequence: 'desc'
    }
  })

  const chainSequence = (previous?.chainSequence ?? 0n) + 1n

  if (chainSequence > 9_223_372_036_854_775_807n) {
    throw new Error('WAREHOUSE_AUDIT_SEQUENCE_EXHAUSTED')
  }

  if (
    input.resourceType === 'LEGAL_ENTITY_SETTINGS' &&
    (input.actionCode !== 'WAREHOUSE_CENTRAL_SET' ||
      !before ||
      before.centralWarehouseId === undefined ||
      !after.centralWarehouseId ||
      input.warehouseId !== after.centralWarehouseId)
  ) {
    throw new Error('INVALID_CENTRAL_WAREHOUSE_AUDIT')
  }

  const snapshot = (subject: WarehouseAuditSubject) => ({
    version: subject.version,
    status: subject.status,

    ...(subject.centralWarehouseId !== undefined
      ? {
          centralWarehouseId: subject.centralWarehouseId
        }
      : {})
  })

  const beforeSnapshot = before ? snapshot(before) : null

  const afterSnapshot = snapshot(after)

  const changedFieldsSnapshot = {
    names: changedFields
  }

  const metadata = {
    format: 'warehouses.data.local.v1',

    warehouseId: input.resourceType === 'WAREHOUSE' ? after.id : (input.warehouseId ?? null),

    storageLocationId:
      input.resourceType === 'STORAGE_LOCATION' ? after.id : (input.storageLocationId ?? null)
  }

  const eventId = randomUUID()
  const occurredAt = new Date()

  const previousEventHash = previous?.eventHash ?? null

  const changeSetHash = hash(changedFieldsSnapshot)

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
    chainSequence: chainSequence.toString(),
    previousEventHash,

    actionCode: input.actionCode,
    reasonCode: input.reasonCode ?? null,

    resourceType: input.resourceType,
    resourceId: after.id,

    resourceVersionBefore: before?.version ?? null,

    resourceVersionAfter: after.version,

    resourceLegalEntityId: input.legalEntityId,

    resourceBranchId: input.branchId,

    occurredAt: occurredAt.toISOString(),

    beforeSnapshot,
    afterSnapshot,
    changedFieldsSnapshot,
    changeSetHash
  }

  await tx.auditEvent.create({
    data: {
      eventId,

      tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId,
      branchId: input.branchId,

      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
      actorDeviceId: actor.deviceId,

      actorKind: 'USER',
      category: 'DATA_CHANGE',
      outcome: 'SUCCESS',
      origin: 'DESKTOP',

      actionCode: input.actionCode,
      reasonCode: input.reasonCode ?? null,

      resourceType: input.resourceType,
      resourceId: after.id,

      resourceVersionBefore: before?.version ?? null,

      resourceVersionAfter: after.version,

      resourceLegalEntityId: input.legalEntityId,

      resourceBranchId: input.branchId,

      ...(beforeSnapshot === null ? {} : { beforeSnapshot }),

      afterSnapshot,
      changedFieldsSnapshot,

      hasFieldChanges: true,

      beforeStateHash: beforeSnapshot === null ? null : hash(beforeSnapshot),

      afterStateHash: hash(afterSnapshot),

      changeSetHash,

      containsPersonalData: false,
      containsSensitiveData: false,

      sensitivity: 'CONFIDENTIAL',
      retentionClass: 'BUSINESS',

      redactionPolicyKey: 'warehouses.status-and-fields-only.v1',

      payloadRedacted: true,
      payloadOmitted: false,

      originNodeKey,
      originDeviceId: actor.deviceId,

      chainKey,
      chainSequence,
      previousEventHash,

      eventHash: hash(envelope),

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
