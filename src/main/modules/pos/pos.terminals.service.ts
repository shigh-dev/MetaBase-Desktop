// src\main\modules\pos\pos.terminals.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  PosTerminalCreateRequest, PosTerminalUpdateRequest, PosTerminalChangeStatusRequest,
  PosTerminalListRequest, PosTerminalIdRequest, PosTerminalListResult, PosTerminalRecord
} from '../../../shared/contracts/pos/pos-terminals'
import {
  isPosTerminalCreateRequest, isPosTerminalUpdateRequest,
  isPosTerminalChangeStatusRequest, isPosTerminalListRequest, isPosTerminalIdRequest
} from '../../../shared/contracts/pos/pos-terminals'
import { POS_PERMISSIONS, authorizePos } from './pos.access'
import type { PosActor } from './pos.access'
import { appendPosAudit } from './pos.audit'

type Tx = Prisma.TransactionClient
const terminalSelect = {
  id: true, legalEntityId: true, branchId: true, code: true,
  name: true, type: true, status: true, defaultWarehouseId: true,
  defaultCurrencyCode: true, defaultPriceListId: true,
  allowsCashPayments: true, allowsNonCashPayments: true,
  allowsReturns: true, requiresDeviceBinding: true, isOfflineEnabled: true,
  version: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.PosTerminalSelect

type Row = Prisma.PosTerminalGetPayload<{ select: typeof terminalSelect }>
function record(row: Row): PosTerminalRecord {
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    code: row.code, name: row.name, type: row.type, status: row.status,
    defaultWarehouseId: row.defaultWarehouseId,
    defaultCurrencyCode: row.defaultCurrencyCode,
    defaultPriceListId: row.defaultPriceListId,
    allowsCashPayments: row.allowsCashPayments,
    allowsNonCashPayments: row.allowsNonCashPayments,
    allowsReturns: row.allowsReturns,
    requiresDeviceBinding: row.requiresDeviceBinding,
    isOfflineEnabled: row.isOfflineEnabled,
    version: row.version, createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString() }
}
function errorMap(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
export async function requirePosBranch(
  tx: Tx, actor: PosActor, legalEntityId: string, branchId: string
): Promise<{ timeZone: string }> {
  const branch = await tx.branch.findFirst({
    where: { tenantId: actor.tenantId, legalEntityId, id: branchId, status: 'ACTIVE' },
    select: { timeZone: true }
  })
  if (!branch) throw new RpcFault('INVALID_REQUEST')
  return branch
}
export async function requirePosDevice(tx: Tx, actor: PosActor,
  legalEntityId: string, branchId: string): Promise<void> {
  const device = await tx.device.findFirst({
    where: { tenantId: actor.tenantId, id: actor.deviceId,
      legalEntityId, branchId, status: 'ACTIVE', trustStatus: 'VERIFIED',
      archivedAt: null }, select: { id: true }
  })
  if (!device) throw new RpcFault('ACCESS_DENIED')
}
export async function requirePosReferences(tx: Tx, actor: PosActor,
  input: { legalEntityId: string; branchId: string; defaultWarehouseId: string;
    defaultCurrencyCode: string; defaultPriceListId: string }): Promise<void> {
  await requirePosBranch(tx, actor, input.legalEntityId, input.branchId)
  const [warehouse, currency, list] = await Promise.all([
    tx.warehouse.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.defaultWarehouseId, status: 'ACTIVE',
      allowShipping: true, allowSalesFulfillment: true, isVirtualWarehouse: false,
      isQuarantineWarehouse: false
    }, select: { id: true } }),
    tx.currency.findFirst({ where: {
      code: input.defaultCurrencyCode, status: 'ACTIVE'
    }, select: { code: true } }),
    tx.priceList.findFirst({ where: {
      tenantId: actor.tenantId, id: input.defaultPriceListId,
      status: 'ACTIVE', currencyCode: input.defaultCurrencyCode,
      OR: [{ legalEntityId: input.legalEntityId }, { legalEntityId: null }],
      AND: [{ OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: new Date() } }] },
        { OR: [{ effectiveUntil: null }, { effectiveUntil: { gte: new Date() } }] }]
    }, select: { id: true } })
  ])
  if (!warehouse || !currency || !list) throw new RpcFault('INVALID_REQUEST')
}

const transitions: Readonly<Record<string, readonly string[]>> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'DISABLED'],
  SUSPENDED: ['ACTIVE', 'DISABLED'],
  DISABLED: ['RETIRED'],
  RETIRED: ['ARCHIVED'],
  ARCHIVED: []
}
export const posTerminalsService = {
  async list(context: RpcContext, input: PosTerminalListRequest): Promise<PosTerminalListResult> {
    if (!isPosTerminalListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.TERMINALS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, ...(input.status ? { status: input.status } : {}) }
    const [total, rows] = await Promise.all([
      db.posTerminal.count({ where }),
      db.posTerminal.findMany({ where, select: terminalSelect,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(record), total, page: input.page, pageSize: input.pageSize }
  },
  async get(context: RpcContext, input: PosTerminalIdRequest): Promise<PosTerminalRecord | null> {
    if (!isPosTerminalIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.TERMINALS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const row = await db.posTerminal.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.terminalId
    }, select: terminalSelect })
    return row ? record(row) : null
  },
  async create(context: RpcContext, input: PosTerminalCreateRequest): Promise<PosTerminalRecord> {
    if (!isPosTerminalCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.TERMINALS_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await requirePosReferences(tx, actor, input)
        const row = await tx.posTerminal.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, code: input.code,
          name: input.name.normalize('NFKC').trim(), type: input.type,
          normalizedName: input.name.normalize('NFKC').trim().toLowerCase(),
          defaultWarehouseId: input.defaultWarehouseId,
          defaultCurrencyCode: input.defaultCurrencyCode,
          defaultPriceListId: input.defaultPriceListId,
          status: 'DRAFT', deviceId: null,
          isOfflineEnabled: false, requiresDeviceBinding: true,
          requiresCashierAuthentication: true,
          allowsCashPayments: input.allowsCashPayments ?? true,
          allowsNonCashPayments: input.allowsNonCashPayments ?? true,
          allowsReturns: input.allowsReturns ?? true,
          allowsCreditSales: false, allowsPriceOverride: false,
          allowsManualDiscount: false, allowMultipleOpenSessions: false,
          requiresSessionOpening: true, requiresSessionClosing: true,
          requiresCloseApproval: true, allowNegativeCashDrawer: false,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: terminalSelect })
        await appendPosAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_TERMINAL_CREATE', resourceType: 'POS_TERMINAL',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['code', 'name', 'type', 'defaultWarehouseId',
            'defaultCurrencyCode', 'defaultPriceListId', 'status']
        })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return errorMap(error) }
  },
  async update(context: RpcContext, input: PosTerminalUpdateRequest): Promise<PosTerminalRecord> {
    if (!isPosTerminalUpdateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.TERMINALS_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const where = { id: input.terminalId, tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId }
        const before = await tx.posTerminal.findFirst({ where,
          select: { version: true, status: true, isSystemProtected: true } })
        if (!before || before.version !== input.version || before.status !== 'DRAFT' ||
          before.isSystemProtected) throw new RpcFault('CONFLICT')
        await requirePosReferences(tx, actor, input)
        const changed = await tx.posTerminal.updateMany({
          where: { ...where, version: input.version, status: 'DRAFT' },
          data: { name: input.name.normalize('NFKC').trim(),
            normalizedName: input.name.normalize('NFKC').trim().toLowerCase(),
            defaultWarehouseId: input.defaultWarehouseId,
            defaultCurrencyCode: input.defaultCurrencyCode,
            defaultPriceListId: input.defaultPriceListId,
            ...(input.allowsCashPayments === undefined ? {} :
              { allowsCashPayments: input.allowsCashPayments }),
            ...(input.allowsNonCashPayments === undefined ? {} :
              { allowsNonCashPayments: input.allowsNonCashPayments }),
            ...(input.allowsReturns === undefined ? {} :
              { allowsReturns: input.allowsReturns }),
            updatedById: actor.userId, version: { increment: 1 } }
        })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const row = await tx.posTerminal.findFirst({ where, select: terminalSelect })
        if (!row) throw new RpcFault('CONFLICT')
        if (!row.allowsCashPayments && !row.allowsNonCashPayments) throw new RpcFault('INVALID_REQUEST')
        await appendPosAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, actionCode: 'POS_TERMINAL_UPDATE',
          resourceType: 'POS_TERMINAL', resourceId: row.id,
          beforeVersion: input.version, beforeStatus: 'DRAFT',
          afterVersion: row.version, afterStatus: row.status,
          fields: ['name', 'defaultWarehouseId', 'defaultCurrencyCode',
            'defaultPriceListId', 'allowsCashPayments', 'allowsNonCashPayments', 'allowsReturns']
        })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return errorMap(error) }
  },
  async changeStatus(context: RpcContext,
    input: PosTerminalChangeStatusRequest): Promise<PosTerminalRecord> {
    if (!isPosTerminalChangeStatusRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.TERMINALS_STATUS,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.terminalId }
        const before = await tx.posTerminal.findFirst({ where })
        if (!before || before.version !== input.version || before.isSystemProtected ||
          !transitions[before.status]?.includes(input.status)) throw new RpcFault('CONFLICT')
        if (input.status === 'ACTIVE') {
          if (!before.defaultWarehouseId || !before.defaultCurrencyCode ||
            !before.defaultPriceListId || before.isOfflineEnabled ||
            !before.requiresDeviceBinding || (before.deviceId !== null && before.deviceId !== actor.deviceId) ||
            before.allowMultipleOpenSessions || !before.requiresCashierAuthentication ||
            !before.requiresSessionOpening || !before.requiresSessionClosing ||
            (!before.allowsCashPayments && !before.allowsNonCashPayments)) {
            throw new RpcFault('CONFLICT')
          }
          await requirePosDevice(tx, actor, input.legalEntityId, input.branchId)
          await requirePosReferences(tx, actor, {
            legalEntityId: input.legalEntityId, branchId: input.branchId,
            defaultWarehouseId: before.defaultWarehouseId,
            defaultCurrencyCode: before.defaultCurrencyCode,
            defaultPriceListId: before.defaultPriceListId
          })
        }
        if (input.status !== 'ACTIVE') {
          const active = await tx.posSession.count({ where: {
            tenantId: actor.tenantId, posTerminalId: input.terminalId,
            status: { in: ['OPENING', 'OPEN', 'SUSPENDED', 'CLOSING', 'PENDING_APPROVAL'] }
          } })
          if (active > 0) throw new RpcFault('CONFLICT')
        }
        const changed = await tx.posTerminal.updateMany({ where: {
          ...where, status: before.status, version: input.version
        }, data: { status: input.status, version: { increment: 1 },
          updatedById: actor.userId,
          ...(input.status === 'ACTIVE' ? { activatedById: actor.userId, activatedAt: new Date(),
            deviceId: actor.deviceId, deviceBindingVersion: { increment: 1 } } : {}),
          ...(input.status === 'SUSPENDED' ? { suspendedAt: new Date() } : {}),
          ...(input.status === 'DISABLED' ? { disabledAt: new Date() } : {}),
          ...(input.status === 'RETIRED' ? { retiredAt: new Date() } : {}),
          ...(input.status === 'ARCHIVED' ? { archivedAt: new Date() } : {})
        } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const row = await tx.posTerminal.findFirst({ where, select: terminalSelect })
        if (!row) throw new RpcFault('CONFLICT')
        await appendPosAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_TERMINAL_STATUS', resourceType: 'POS_TERMINAL',
          resourceId: row.id, beforeVersion: before.version, beforeStatus: before.status,
          afterVersion: row.version, afterStatus: row.status, fields: ['status', 'version']
        })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return errorMap(error) }
  }
}
