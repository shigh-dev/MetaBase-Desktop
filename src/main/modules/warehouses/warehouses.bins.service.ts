import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authSessionService } from '../auth/auth.session'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isCreateStorageBinRequest,
  isStorageBinIdRequest,
  isStorageBinListRequest,
  isStorageBinStatusRequest,
  isUpdateStorageBinRequest
} from '../../../shared/contracts/storage-bins'
import type {
  CreateStorageBinRequest,
  StorageBinIdRequest,
  StorageBinListRequest,
  StorageBinListResult,
  StorageBinRecord,
  StorageBinStatusRequest,
  UpdateStorageBinRequest
} from '../../../shared/contracts/storage-bins'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from './warehouses.permission-definitions'
import type { WarehouseActor } from './warehouses.permission-definitions'
import {
  canChangeStorageBinStatus,
  isStorageBinConfigurationConsistent,
  mayEditStorageBin
} from './warehouses.policies'
import { appendWarehouseAudit } from './warehouses.audit'
import { assertStorageBinMayArchive, assertStorageBinMayBecomeInactive } from './warehouses.bins.dependencies'
import {
  binEditableData, binTouchesSensitive, normalizeBinOptional,
  normalizeBinText, storageBinSelect, toStorageBinRecord
} from './warehouses.bins.data'
import type { StorageBinRow } from './warehouses.bins.data'

type Tx = Prisma.TransactionClient

type ParentLocation = {
  id: string; tenantId: string; legalEntityId: string; branchId: string;
  warehouseId: string; status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED' | 'ARCHIVED';
  isQuarantineLocation: boolean; hasBins: boolean; version: number
}
type ParentWarehouse = {
  id: string; tenantId: string; legalEntityId: string; branchId: string;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'ARCHIVED'
}

const locationSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true,
  warehouseId: true, status: true, isQuarantineLocation: true,
  hasBins: true, version: true
} as const satisfies Prisma.StorageLocationSelect
const warehouseSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true, status: true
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

function binWhere(row: Pick<StorageBinRow,
  'tenantId' | 'legalEntityId' | 'branchId' | 'warehouseId' | 'storageLocationId'
>) {
  return {
    tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId
  }
}

function locationWhere(location: ParentLocation) {
  return {
    tenantId: location.tenantId, legalEntityId: location.legalEntityId,
    branchId: location.branchId, warehouseId: location.warehouseId,
    storageLocationId: location.id
  }
}

async function getLocation(tx: Tx, tenantId: string, id: string): Promise<ParentLocation> {
  const row = await tx.storageLocation.findFirst({
    where: { tenantId, id }, select: locationSelect
  })
  if (!row) fail('INVALID_REQUEST')
  return row
}

async function getBin(tx: Tx, tenantId: string, id: string): Promise<StorageBinRow> {
  const row = await tx.storageBin.findFirst({
    where: { tenantId, id }, select: storageBinSelect
  })
  if (!row) fail('INVALID_REQUEST')
  return row
}

async function assertActiveOwnership(tx: Tx, location: ParentLocation): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({
      where: { id: location.tenantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    }),
    tx.legalEntity.findFirst({
      where: { tenantId: location.tenantId, id: location.legalEntityId,
        status: 'ACTIVE', archivedAt: null }, select: { id: true }
    }),
    tx.branch.findFirst({
      where: { tenantId: location.tenantId, legalEntityId: location.legalEntityId,
        id: location.branchId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    })
  ])
  if (!tenant || !entity || !branch) fail('INVALID_REQUEST')
}

async function assertParentWritable(tx: Tx, location: ParentLocation): Promise<void> {
  if (location.status !== 'ACTIVE') fail('INVALID_REQUEST')
  const warehouse: ParentWarehouse | null = await tx.warehouse.findFirst({
    where: { tenantId: location.tenantId, legalEntityId: location.legalEntityId,
      branchId: location.branchId, id: location.warehouseId }, select: warehouseSelect
  })
  if (!warehouse || !['DRAFT', 'ACTIVE', 'PAUSED'].includes(warehouse.status)) {
    fail('INVALID_REQUEST')
  }
  await assertActiveOwnership(tx, location)
}

async function requireBinLocation(tx: Tx, bin: StorageBinRow): Promise<ParentLocation> {
  const location = await getLocation(tx, bin.tenantId, bin.storageLocationId)
  if (location.tenantId !== bin.tenantId || location.legalEntityId !== bin.legalEntityId ||
      location.branchId !== bin.branchId || location.warehouseId !== bin.warehouseId) {
    fail('CONFLICT')
  }
  return location
}

function assertBinConfiguration(value: {
  minimumTemperatureMilliCelsius: number | null;
  maximumTemperatureMilliCelsius: number | null;
  isDefault: boolean;
  status: StorageBinRow['status'];
  isQuarantineBin: boolean;
  requiresQualityInspection: boolean;
  type: StorageBinRow['type']
}, location: ParentLocation): void {
  if (!isStorageBinConfigurationConsistent(value) ||
      (value.isQuarantineBin && !value.requiresQualityInspection) ||
      (value.type === 'COLD_STORAGE' && (value.minimumTemperatureMilliCelsius === null ||
        value.maximumTemperatureMilliCelsius === null)) ||
      (value.isDefault && (value.status !== 'ACTIVE' || value.isQuarantineBin ||
        location.isQuarantineLocation))) {
    fail('INVALID_REQUEST')
  }
}

async function canReadSensitive(context: RpcContext, scope: Pick<ParentLocation, 'legalEntityId' | 'branchId'>): Promise<boolean> {
  try {
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.SENSITIVE_VIEW,
      scope.legalEntityId, scope.branchId)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

async function requireSensitiveManage(context: RpcContext, scope: Pick<ParentLocation, 'legalEntityId' | 'branchId'>): Promise<void> {
  await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.SENSITIVE_MANAGE,
    scope.legalEntityId, scope.branchId)
}

async function clearBinDefaults(
  tx: Tx, actor: WarehouseActor, location: ParentLocation, exceptId?: string
): Promise<void> {
  const oldDefaults = await tx.storageBin.findMany({
    where: { ...locationWhere(location), isDefault: true,
      ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: storageBinSelect, take: 501, orderBy: { id: 'asc' }
  })
  if (oldDefaults.length > 500) fail('CONFLICT')
  for (const before of oldDefaults) {
    if (before.isSystemProtected) fail('CONFLICT')
    const changed = await tx.storageBin.updateMany({
      where: { ...binWhere(before), id: before.id, version: before.version, isDefault: true },
      data: { isDefault: false, version: { increment: 1 }, updatedById: actor.userId }
    })
    if (changed.count !== 1) fail('CONFLICT')
    const after = await getBin(tx, actor.tenantId, before.id)
    await appendWarehouseAudit(tx, actor, {
      resourceType: 'STORAGE_BIN', actionCode: 'STORAGE_BIN_DEFAULT_CLEARED',
      before, after, legalEntityId: before.legalEntityId, branchId: before.branchId,
      warehouseId: before.warehouseId, storageLocationId: before.storageLocationId,
      changedFields: ['isDefault']
    })
  }
}

async function markLocationHasBins(
  tx: Tx, actor: WarehouseActor, location: ParentLocation
): Promise<void> {
  if (location.hasBins) return
  const before = await tx.storageLocation.findFirst({
    where: { tenantId: actor.tenantId, id: location.id }, select: locationSelect
  })
  if (!before || before.version !== location.version || before.hasBins) fail('CONFLICT')
  const result = await tx.storageLocation.updateMany({
    where: { tenantId: before.tenantId, legalEntityId: before.legalEntityId,
      branchId: before.branchId, warehouseId: before.warehouseId,
      id: before.id, version: before.version, hasBins: false },
    data: { hasBins: true, version: { increment: 1 }, updatedById: actor.userId }
  })
  if (result.count !== 1) fail('CONFLICT')
  const after = await tx.storageLocation.findFirst({
    where: { tenantId: actor.tenantId, id: location.id }, select: locationSelect
  })
  if (!after) fail('CONFLICT')
  await appendWarehouseAudit(tx, actor, {
    resourceType: 'STORAGE_LOCATION', actionCode: 'STORAGE_LOCATION_UPDATE',
    before: { id: before.id, tenantId: before.tenantId,
      version: before.version, status: before.status },
    after: { id: after.id, tenantId: after.tenantId,
      version: after.version, status: after.status },
    legalEntityId: after.legalEntityId, branchId: after.branchId,
    warehouseId: after.warehouseId, changedFields: ['hasBins']
  })
}

export class WarehouseBinsService {
  async list(context: RpcContext, request: StorageBinListRequest): Promise<StorageBinListResult> {
    if (!isStorageBinListRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const location = await db.storageLocation.findFirst({
      where: { tenantId, id: request.storageLocationId, warehouseId: request.warehouseId },
      select: locationSelect
    })
    if (!location) return { items: [], total: 0, page: request.page, pageSize: request.pageSize }
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.BINS_VIEW,
      location.legalEntityId, location.branchId)
    const sensitive = await canReadSensitive(context, location)
    const term = normalizeBinText(request.search ?? '')
    const where: Prisma.StorageBinWhereInput = {
      ...locationWhere(location),
      ...(request.type && request.type !== 'ALL' ? { type: request.type } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),
      ...(term ? { OR: [
        { code: { contains: term } }, { name: { contains: term } },
        { barcodeNormalized: { contains: term.toUpperCase() } },
        { positionLabel: { contains: term } }
      ] } : {})
    }
    const [rows, total] = await Promise.all([
      db.storageBin.findMany({ where, select: storageBinSelect,
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize }),
      db.storageBin.count({ where })
    ])
    return { items: rows.map((row: StorageBinRow) => toStorageBinRecord(row, sensitive)),
      total, page: request.page, pageSize: request.pageSize }
  }

  async get(context: RpcContext, request: StorageBinIdRequest): Promise<StorageBinRecord | null> {
    if (!isStorageBinIdRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const bin = await db.storageBin.findFirst({
      where: { tenantId, id: request.storageBinId }, select: storageBinSelect
    })
    if (!bin) return null
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.BINS_VIEW,
      bin.legalEntityId, bin.branchId)
    const sensitive = await canReadSensitive(context, bin)
    return toStorageBinRecord(bin, sensitive)
  }

  async create(context: RpcContext, request: CreateStorageBinRequest): Promise<StorageBinRecord> {
    if (!isCreateStorageBinRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const parent = await db.storageLocation.findFirst({
      where: { tenantId, id: request.storageLocationId, warehouseId: request.warehouseId },
      select: locationSelect
    })
    if (!parent) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.BINS_MANAGE,
      parent.legalEntityId, parent.branchId)
    if (binTouchesSensitive(request)) await requireSensitiveManage(context, parent)
    const sensitive = await canReadSensitive(context, parent)
    const initial = {
      minimumTemperatureMilliCelsius: request.minimumTemperatureMilliCelsius ?? null,
      maximumTemperatureMilliCelsius: request.maximumTemperatureMilliCelsius ?? null,
      isDefault: request.isDefault ?? false, status: 'ACTIVE' as const,
      isQuarantineBin: request.isQuarantineBin ?? false,
      requiresQualityInspection: request.requiresQualityInspection ?? false,
      type: request.type ?? 'STANDARD'
    }
    assertBinConfiguration(initial, parent)
    const data = binEditableData(Object.fromEntries(
      Object.entries(request).filter(([key]) => !['warehouseId', 'storageLocationId', 'code'].includes(key))
    ) as CreateStorageBinRequest)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const currentParent = await getLocation(tx, actor.tenantId, request.storageLocationId)
        if (currentParent.warehouseId !== request.warehouseId ||
            currentParent.legalEntityId !== parent.legalEntityId ||
            currentParent.branchId !== parent.branchId) fail('CONFLICT')
        await assertParentWritable(tx, currentParent)
        assertBinConfiguration(initial, currentParent)
        if (initial.isDefault) await clearBinDefaults(tx, actor, currentParent)
        const created = await tx.storageBin.create({
          data: {
            ...data,
            tenantId: actor.tenantId, legalEntityId: currentParent.legalEntityId,
            branchId: currentParent.branchId, warehouseId: currentParent.warehouseId,
            storageLocationId: currentParent.id, code: request.code,
            status: 'ACTIVE', isDefault: initial.isDefault,
            activatedAt: new Date(), createdById: actor.userId,
            updatedById: actor.userId, originDeviceId: actor.deviceId
          } as Prisma.StorageBinUncheckedCreateInput,
          select: storageBinSelect
        })
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_BIN', actionCode: 'STORAGE_BIN_CREATE',
          before: null, after: created,
          legalEntityId: created.legalEntityId, branchId: created.branchId,
          warehouseId: created.warehouseId, storageLocationId: created.storageLocationId,
          changedFields: ['code', 'status', 'activatedAt',
            ...Object.keys(request).filter((key) =>
              key !== 'warehouseId' && key !== 'storageLocationId' && key !== 'code'),
            ...(request.barcode !== undefined ? ['barcodeNormalized'] : [])]
        })
        await markLocationHasBins(tx, actor, currentParent)
        return toStorageBinRecord(created, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async update(context: RpcContext, request: UpdateStorageBinRequest): Promise<StorageBinRecord> {
    if (!isUpdateStorageBinRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const before = await db.storageBin.findFirst({
      where: { tenantId, id: request.storageBinId }, select: storageBinSelect
    })
    if (!before) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.BINS_MANAGE,
      before.legalEntityId, before.branchId)
    if (binTouchesSensitive(request.changes)) await requireSensitiveManage(context, before)
    const sensitive = await canReadSensitive(context, before)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await getBin(tx, actor.tenantId, request.storageBinId)
        if (current.version !== request.version || current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId || current.warehouseId !== before.warehouseId ||
            current.storageLocationId !== before.storageLocationId) fail('CONFLICT')
        const location = await requireBinLocation(tx, current)
        await assertParentWritable(tx, location)
        if (!mayEditStorageBin(current.status, current.isSystemProtected)) fail('INVALID_REQUEST')
        const merged = { ...current, ...request.changes }
        assertBinConfiguration(merged, location)
        if (merged.isDefault && current.isDefault === false) {
          await clearBinDefaults(tx, actor, location, current.id)
        }
        const data = binEditableData(request.changes)
        const result = await tx.storageBin.updateMany({
          where: { ...binWhere(current), id: current.id, version: request.version },
          data: { ...data, version: { increment: 1 }, updatedById: actor.userId,
            ...(Object.hasOwn(request.changes, 'operationalSettings') ? {
              operationalSettingsVersion: { increment: 1 }
            } : {}) }
        })
        if (result.count !== 1) fail('CONFLICT')
        const updated = await getBin(tx, actor.tenantId, current.id)
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_BIN', actionCode: 'STORAGE_BIN_UPDATE',
          before: current, after: updated,
          legalEntityId: current.legalEntityId, branchId: current.branchId,
          warehouseId: current.warehouseId, storageLocationId: current.storageLocationId,
          changedFields: [...Object.keys(request.changes),
            ...(Object.hasOwn(request.changes, 'barcode') ? ['barcodeNormalized'] : []),
            ...(Object.hasOwn(request.changes, 'operationalSettings') ?
              ['operationalSettingsVersion'] : [])]
        })
        return toStorageBinRecord(updated, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async changeStatus(
    context: RpcContext, request: StorageBinStatusRequest
  ): Promise<StorageBinRecord> {
    if (!isStorageBinStatusRequest(request)) fail('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const before = await db.storageBin.findFirst({
      where: { tenantId, id: request.storageBinId }, select: storageBinSelect
    })
    if (!before) fail('INVALID_REQUEST')
    const actor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.BINS_MANAGE,
      before.legalEntityId, before.branchId)
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
      before.legalEntityId, before.branchId)
    const sensitive = await canReadSensitive(context, before)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await getBin(tx, actor.tenantId, request.storageBinId)
        if (current.version !== request.version || current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId || current.warehouseId !== before.warehouseId ||
            current.storageLocationId !== before.storageLocationId) fail('CONFLICT')
        const location = await requireBinLocation(tx, current)
        await assertParentWritable(tx, location)
        if (current.isSystemProtected ||
            !canChangeStorageBinStatus(current.status, request.status)) fail('INVALID_REQUEST')
        if (request.status === 'ACTIVE') {
          assertBinConfiguration({ ...current, status: 'ACTIVE' }, location)
        }
        if (request.status === 'INACTIVE') {
          await assertStorageBinMayBecomeInactive(tx, current)
        }
        if (request.status === 'ARCHIVED') {
          await assertStorageBinMayArchive(tx, current)
        }
        const now = new Date()
        const unsetDefault = current.isDefault && request.status !== 'ACTIVE'
        const result = await tx.storageBin.updateMany({
          where: { ...binWhere(current), id: current.id, version: current.version },
          data: {
            status: request.status,
            statusReasonCode: normalizeBinOptional(request.reasonCode ?? null),
            ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
            ...(request.status === 'BLOCKED' || request.status === 'QUARANTINE' ?
              { blockedAt: now } : {}),
            ...(request.status === 'INACTIVE' ? { deactivatedAt: now } : {}),
            ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {}),
            ...(unsetDefault ? { isDefault: false } : {}),
            version: { increment: 1 }, updatedById: actor.userId
          }
        })
        if (result.count !== 1) fail('CONFLICT')
        const updated = await getBin(tx, actor.tenantId, current.id)
        await appendWarehouseAudit(tx, actor, {
          resourceType: 'STORAGE_BIN', actionCode: 'STORAGE_BIN_STATUS',
          before: current, after: updated,
          legalEntityId: current.legalEntityId, branchId: current.branchId,
          warehouseId: current.warehouseId, storageLocationId: current.storageLocationId,
          changedFields: ['status', 'statusReasonCode',
            ...(request.status === 'ACTIVE' ? ['activatedAt'] : []),
            ...(request.status === 'BLOCKED' || request.status === 'QUARANTINE' ?
              ['blockedAt'] : []),
            ...(request.status === 'INACTIVE' ? ['deactivatedAt'] : []),
            ...(request.status === 'ARCHIVED' ? ['archivedAt'] : []),
            ...(unsetDefault ? ['isDefault'] : [])],
          reasonCode: request.reasonCode
        })
        return toStorageBinRecord(updated, sensitive)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }
}

export const warehouseBinsService = new WarehouseBinsService()
