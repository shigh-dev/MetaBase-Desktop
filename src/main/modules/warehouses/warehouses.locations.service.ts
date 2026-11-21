import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authSessionService } from '../auth/auth.session'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isCreateStorageLocationRequest,
  isStorageLocationIdRequest,
  isStorageLocationListRequest,
  isStorageLocationStatusRequest,
  isUpdateStorageLocationRequest
} from '../../../shared/contracts/storage-locations'
import type {
  CreateStorageLocationRequest,
  StorageLocationIdRequest,
  StorageLocationListRequest,
  StorageLocationListResult,
  StorageLocationRecord,
  StorageLocationStatusRequest,
  UpdateStorageLocationRequest
} from '../../../shared/contracts/storage-locations'
import {
  authorizeWarehouseOperation,
  WAREHOUSE_PERMISSIONS
} from './warehouses.permission-definitions'
import type { WarehouseActor } from './warehouses.permission-definitions'
import {
  canChangeStorageLocationStatus,
  isStorageLocationConfigurationConsistent,
  mayEditStorageLocation,
  requiresLocationEmptyDependencyCheck
} from './warehouses.policies'
import { appendWarehouseAudit } from './warehouses.audit'
import {
  assertStorageLocationMayArchive,
  assertStorageLocationMayBecomeInactive
} from './warehouses.locations.dependencies'
import {
  locationEditableData,
  locationTouchesSensitive,
  makeLocationPath,
  normalizeLocationOptional,
  normalizeLocationText,
  storageLocationSelect,
  toStorageLocationRecord
} from './warehouses.locations.data'
import type { StorageLocationRow } from './warehouses.locations.data'

type Tx = Prisma.TransactionClient

type ParentWarehouse = {
  id: string
  tenantId: string
  legalEntityId: string
  branchId: string
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'ARCHIVED'
}

const parentSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true,
  status: true
} as const satisfies Prisma.WarehouseSelect

function fail(code: 'INVALID_PAYLOAD' | 'INVALID_REQUEST' | 'ACCESS_DENIED' | 'CONFLICT'): never {
  throw new RpcFault(code)
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') return fail('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') return fail('INVALID_REQUEST')
  }
  throw error
}

async function requireTenant(context: RpcContext): Promise<string> {
  if (context.principal.kind !== 'session') fail('ACCESS_DENIED')
  const principal = context.principal
  const session = await authSessionService.requireAuthenticated(context.senderId)
  if (session.userId !== principal.userId || session.tenantId !== principal.tenantId ||
      session.deviceId !== principal.deviceId || session.sessionId !== principal.sessionId) {
    fail('ACCESS_DENIED')
  }
  return principal.tenantId
}

function scopeWhere(value: {
  tenantId: string
  legalEntityId: string
  branchId: string
  warehouseId: string
}) {
  return {
    tenantId: value.tenantId,
    legalEntityId: value.legalEntityId,
    branchId: value.branchId,
    warehouseId: value.warehouseId
  }
}

function parentWhere(value: ParentWarehouse) {
  return {
    tenantId: value.tenantId,
    legalEntityId: value.legalEntityId,
    branchId: value.branchId,
    warehouseId: value.id
  }
}

async function getParent(
  tx: Tx,
  tenantId: string,
  warehouseId: string
): Promise<ParentWarehouse> {
  const parent = await tx.warehouse.findFirst({
    where: { tenantId, id: warehouseId }, select: parentSelect
  })
  if (!parent) fail('INVALID_REQUEST')
  return parent
}

async function getLocation(tx: Tx, tenantId: string, id: string): Promise<StorageLocationRow> {
  const row = await tx.storageLocation.findFirst({
    where: { tenantId, id }, select: storageLocationSelect
  })
  if (!row) fail('INVALID_REQUEST')
  return row
}

function assertParentWritable(parent: ParentWarehouse): void {
  if (!['DRAFT', 'ACTIVE', 'PAUSED'].includes(parent.status)) fail('INVALID_REQUEST')
}

async function assertActiveOwnership(tx: Tx, parent: ParentWarehouse): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({
      where: { id: parent.tenantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    }),
    tx.legalEntity.findFirst({
      where: { tenantId: parent.tenantId, id: parent.legalEntityId,
        status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    }),
    tx.branch.findFirst({
      where: { tenantId: parent.tenantId, legalEntityId: parent.legalEntityId,
        id: parent.branchId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    })
  ])
  if (!tenant || !entity || !branch) fail('INVALID_REQUEST')
}

function assertLocationConfiguration(value: {
  type: StorageLocationRow['type']
  isQuarantineLocation: boolean
  requiresQualityInspection: boolean
  isDefault: boolean
  status: StorageLocationRow['status']
}): void {
  if (!isStorageLocationConfigurationConsistent(value) ||
      (value.isDefault && (value.status !== 'ACTIVE' || value.isQuarantineLocation))) {
    fail('INVALID_REQUEST')
  }
}

function pathFrom(value: Pick<StorageLocationRow,
  'floorCode' | 'zoneCode' | 'aisleCode' | 'rackCode' | 'sectionCode'
>): string | null {
  return makeLocationPath(value)
}

async function canReadSensitive(
  context: RpcContext,
  parent: Pick<ParentWarehouse, 'legalEntityId' | 'branchId'>
): Promise<boolean> {
  try {
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.SENSITIVE_VIEW,
      parent.legalEntityId, parent.branchId)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

async function assertCanEditSensitive(
  context: RpcContext,
  parent: Pick<ParentWarehouse, 'legalEntityId' | 'branchId'>
): Promise<void> {
  await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.SENSITIVE_MANAGE,
    parent.legalEntityId, parent.branchId)
}

async function clearLocationDefaults(
  tx: Tx,
  actor: WarehouseActor,
  parent: ParentWarehouse,
  exceptId?: string
): Promise<void> {
  const others = await tx.storageLocation.findMany({
    where: {
      ...parentWhere(parent), isDefault: true,
      ...(exceptId ? { id: { not: exceptId } } : {})
    },
    select: storageLocationSelect,
    take: 501,
    orderBy: { id: 'asc' }
  })
  if (others.length > 500) fail('CONFLICT')
  for (const other of others) {
    if (other.isSystemProtected) fail('CONFLICT')
    const changed = await tx.storageLocation.updateMany({
      where: { ...scopeWhere(other), id: other.id,
        version: other.version, isDefault: true },
      data: { isDefault: false, version: { increment: 1 }, updatedById: actor.userId }
    })
    if (changed.count !== 1) fail('CONFLICT')
    const updated = await getLocation(tx, actor.tenantId, other.id)
    await appendWarehouseAudit(tx, actor, {
      resourceType: 'STORAGE_LOCATION',
      actionCode: 'STORAGE_LOCATION_DEFAULT_CLEARED',
      before: other, after: updated,
      warehouseId: parent.id, legalEntityId: parent.legalEntityId,
      branchId: parent.branchId, changedFields: ['isDefault']
    })
  }
}

async function assertParentAndChildConsistent(
  tx: Tx,
  actor: WarehouseActor,
  row: StorageLocationRow
): Promise<ParentWarehouse> {
  const parent = await getParent(tx, actor.tenantId, row.warehouseId)
  if (parent.legalEntityId !== row.legalEntityId ||
      parent.branchId !== row.branchId || parent.tenantId !== row.tenantId) {
    fail('CONFLICT')
  }
  return parent
}

export class WarehouseLocationsService {
  async list(
    context: RpcContext,
    request: StorageLocationListRequest
  ): Promise<StorageLocationListResult> {
    if (!isStorageLocationListRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const parent = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId }, select: parentSelect
    })
    if (!parent) return { items: [], total: 0, page: request.page, pageSize: request.pageSize }
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.LOCATIONS_VIEW,
      parent.legalEntityId, parent.branchId)
    const sensitive = await canReadSensitive(context, parent)
    const term = normalizeLocationText(request.search ?? '')
    const where: Prisma.StorageLocationWhereInput = {
      ...parentWhere(parent),
      ...(request.type && request.type !== 'ALL' ? { type: request.type } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),
      ...(request.zoneCode ? { zoneCode: normalizeLocationOptional(request.zoneCode) } : {}),
      ...(term ? { OR: [
        { code: { contains: term } }, { name: { contains: term } },
        { normalizedName: { contains: term.toLowerCase() } },
        { barcodeNormalized: { contains: term } }
      ] } : {})
    }
    const [rows, total] = await Promise.all([
      db.storageLocation.findMany({
        where, select: storageLocationSelect,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.storageLocation.count({ where })
    ])
    return {
      items: rows.map((row: StorageLocationRow) => toStorageLocationRecord(row, sensitive)),
      total, page: request.page, pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: StorageLocationIdRequest
  ): Promise<StorageLocationRecord | null> {
    if (!isStorageLocationIdRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const row = await db.storageLocation.findFirst({
      where: { tenantId, id: request.storageLocationId }, select: storageLocationSelect
    })
    if (!row) return null
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.LOCATIONS_VIEW,
      row.legalEntityId, row.branchId)
    return toStorageLocationRecord(row, await canReadSensitive(context, row))
  }

  async create(
    context: RpcContext,
    request: CreateStorageLocationRequest
  ): Promise<StorageLocationRecord> {
    if (!isCreateStorageLocationRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const existingParent = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId }, select: parentSelect
    })
    if (!existingParent) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.LOCATIONS_MANAGE,
      existingParent.legalEntityId, existingParent.branchId)
    if (locationTouchesSensitive(request)) await assertCanEditSensitive(context, existingParent)
    const sensitive = await canReadSensitive(context, existingParent)
    const data = locationEditableData(request)
    const fields = {
      type: request.type ?? 'GENERAL',
      isQuarantineLocation: request.isQuarantineLocation ?? false,
      requiresQualityInspection: request.requiresQualityInspection ?? false,
      isDefault: request.isDefault ?? false,
      status: 'ACTIVE' as const
    }
    assertLocationConfiguration(fields)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await getParent(tx, actor.tenantId, request.warehouseId)
        if (parent.legalEntityId !== existingParent.legalEntityId ||
            parent.branchId !== existingParent.branchId) fail('CONFLICT')
        assertParentWritable(parent)
        await assertActiveOwnership(tx, parent)
        if (fields.isDefault) await clearLocationDefaults(tx, actor, parent)
        const created = await tx.storageLocation.create({
          data: {
            ...data,
            tenantId: actor.tenantId,
            legalEntityId: parent.legalEntityId,
            branchId: parent.branchId,
            warehouseId: parent.id,
            code: request.code,
            name: normalizeLocationText(request.name),
            normalizedName: normalizeLocationText(request.name).toLowerCase(),
            locationPath: makeLocationPath({
              floorCode: request.floorCode ?? null,
              zoneCode: request.zoneCode ?? null,
              aisleCode: request.aisleCode ?? null,
              rackCode: request.rackCode ?? null,
              sectionCode: request.sectionCode ?? null
            }),
            status: 'ACTIVE',
            hasBins: false,
            isDefault: fields.isDefault,
            activatedAt: new Date(),
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          } as Prisma.StorageLocationUncheckedCreateInput,
          select: storageLocationSelect
        })
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_LOCATION', actionCode: 'STORAGE_LOCATION_CREATE',
          before: null, after: created,
          legalEntityId: parent.legalEntityId, branchId: parent.branchId,
          warehouseId: parent.id,
          changedFields: ['code', 'status', 'name', 'normalizedName', 'locationPath',
            'hasBins', 'activatedAt',
            ...(request.barcode !== undefined ? ['barcodeNormalized'] : []),
            ...Object.keys(request).filter((key) => key !== 'warehouseId')]
        })
        return toStorageLocationRecord(created, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateStorageLocationRequest
  ): Promise<StorageLocationRecord> {
    if (!isUpdateStorageLocationRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const before = await db.storageLocation.findFirst({
      where: { tenantId, id: request.storageLocationId }, select: storageLocationSelect
    })
    if (!before) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.LOCATIONS_MANAGE,
      before.legalEntityId, before.branchId)
    if (locationTouchesSensitive(request.changes)) await assertCanEditSensitive(context, before)
    const sensitive = await canReadSensitive(context, before)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await getLocation(tx, actor.tenantId, request.storageLocationId)
        if (current.version !== request.version ||
            current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId ||
            current.warehouseId !== before.warehouseId) fail('CONFLICT')
        const parent = await assertParentAndChildConsistent(tx, actor, current)
        assertParentWritable(parent)
        await assertActiveOwnership(tx, parent)
        if (!mayEditStorageLocation(current.status, current.isSystemProtected)) {
          fail('INVALID_REQUEST')
        }
        const merged = { ...current, ...request.changes }
        assertLocationConfiguration(merged)
        const data = locationEditableData(request.changes)
        const changesPath = ['floorCode', 'zoneCode', 'aisleCode', 'rackCode', 'sectionCode']
          .some((key) => Object.hasOwn(request.changes, key))
        if (changesPath) data.locationPath = pathFrom(merged)
        if (merged.isDefault && current.isDefault === false) {
          await clearLocationDefaults(tx, actor, parent, current.id)
        }
        const result = await tx.storageLocation.updateMany({
          where: { ...scopeWhere(current), id: current.id, version: request.version },
          data: {
            ...data,
            version: { increment: 1 }, updatedById: actor.userId,
            ...(Object.hasOwn(request.changes, 'operationalSettings') ? {
              operationalSettingsVersion: { increment: 1 }
            } : {})
          }
        })
        if (result.count !== 1) fail('CONFLICT')
        const updated = await getLocation(tx, actor.tenantId, current.id)
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_LOCATION', actionCode: 'STORAGE_LOCATION_UPDATE',
          before: current, after: updated,
          warehouseId: current.warehouseId,
          legalEntityId: current.legalEntityId, branchId: current.branchId,
          changedFields: [...Object.keys(request.changes),
            ...(Object.hasOwn(request.changes, 'name') ? ['normalizedName'] : []),
            ...(changesPath ? ['locationPath'] : []),
            ...(Object.hasOwn(request.changes, 'barcode') ? ['barcodeNormalized'] : []),
            ...(Object.hasOwn(request.changes, 'operationalSettings')
              ? ['operationalSettingsVersion'] : [])]
        })
        return toStorageLocationRecord(updated, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: StorageLocationStatusRequest
  ): Promise<StorageLocationRecord> {
    if (!isStorageLocationStatusRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const before = await db.storageLocation.findFirst({
      where: { tenantId, id: request.storageLocationId }, select: storageLocationSelect
    })
    if (!before) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.LOCATIONS_MANAGE,
      before.legalEntityId, before.branchId)
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
      before.legalEntityId, before.branchId)
    const sensitive = await canReadSensitive(context, before)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await getLocation(tx, actor.tenantId, request.storageLocationId)
        if (current.version !== request.version ||
            current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId ||
            current.warehouseId !== before.warehouseId) fail('CONFLICT')
        const parent = await assertParentAndChildConsistent(tx, actor, current)
        assertParentWritable(parent)
        await assertActiveOwnership(tx, parent)
        if (current.isSystemProtected ||
            !canChangeStorageLocationStatus(current.status, request.status)) {
          fail('INVALID_REQUEST')
        }
        if (request.status === 'ACTIVE') assertLocationConfiguration({ ...current, status: 'ACTIVE' })
        if (request.status === 'INACTIVE') {
          await assertStorageLocationMayBecomeInactive(tx, current)
        }
        if (requiresLocationEmptyDependencyCheck(request.status)) {
          await assertStorageLocationMayArchive(tx, current)
        }
        const now = new Date()
        const shouldUnsetDefault = request.status !== 'ACTIVE' && current.isDefault
        const result = await tx.storageLocation.updateMany({
          where: { ...scopeWhere(current), id: current.id, version: current.version },
          data: {
            status: request.status,
            statusReasonCode: normalizeLocationOptional(request.reasonCode ?? null),
            ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
            ...(request.status === 'BLOCKED' ? { blockedAt: now } : {}),
            ...(request.status === 'INACTIVE' ? { deactivatedAt: now } : {}),
            ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {}),
            ...(shouldUnsetDefault ? { isDefault: false } : {}),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (result.count !== 1) fail('CONFLICT')
        const updated = await getLocation(tx, actor.tenantId, current.id)
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_LOCATION', actionCode: 'STORAGE_LOCATION_STATUS',
          before: current, after: updated,
          warehouseId: current.warehouseId,
          legalEntityId: current.legalEntityId, branchId: current.branchId,
          changedFields: ['status', 'statusReasonCode',
            ...(request.status === 'ACTIVE' ? ['activatedAt'] : []),
            ...(request.status === 'BLOCKED' ? ['blockedAt'] : []),
            ...(request.status === 'INACTIVE' ? ['deactivatedAt'] : []),
            ...(request.status === 'ARCHIVED' ? ['archivedAt'] : []),
            ...(shouldUnsetDefault ? ['isDefault'] : [])],
          reasonCode: request.reasonCode
        })
        return toStorageLocationRecord(updated, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }
}

export const warehouseLocationsService = new WarehouseLocationsService()
