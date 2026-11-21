import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  InventoryTransferListRequest, InventoryTransferIdRequest,
  InventoryTransferLineListRequest, InventoryTransferCreateRequest,
  InventoryTransferAddLineRequest, InventoryTransferVersionRequest,
  InventoryTransferShipRequest, InventoryTransferReceiveRequest,
  InventoryTransferListResult, InventoryTransferLineListResult,
  InventoryTransferRecord, InventoryTransferLineRecord
} from '../../../shared/contracts/inventory-transfers'
import {
  isInventoryTransferListRequest, isInventoryTransferIdRequest,
  isInventoryTransferLineListRequest, isInventoryTransferCreateRequest,
  isInventoryTransferAddLineRequest, isInventoryTransferVersionRequest,
  isInventoryTransferShipRequest, isInventoryTransferReceiveRequest
} from '../../../shared/contracts/inventory-transfers'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { inventoryReadTenant } from './inventory.movements.service'
import { transferSelect, transferLineSelect, transferToRecord, transferLineToRecord } from './inventory.transfers.data'
import { createInventoryTransfer, addInventoryTransferLine,
  submitInventoryTransfer, approveInventoryTransfer } from './inventory.transfers.workflow'
import { shipApprovedInventoryTransfer, receivePostedInventoryTransfer } from './inventory.transfers.posting'

type Tx = Prisma.TransactionClient

async function getVisibleTransfer(context: RpcContext, transferId: string) {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  const transfer = await db.stockTransfer.findFirst({ where: { tenantId, id: transferId },
    select: transferSelect })
  if (!transfer) return null
  try {
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
      transfer.legalEntityId, transfer.fromBranchId)
  } catch (err: unknown) {
    if (!(err instanceof RpcFault && err.code === 'ACCESS_DENIED')) throw err
    try {
      await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
        transfer.legalEntityId, transfer.toBranchId)
    } catch (err2: unknown) {
      if (err2 instanceof RpcFault && err2.code === 'ACCESS_DENIED') return null
      throw err2
    }
  }
  return transfer
}

async function authorizedTransferActor(context: RpcContext, transferId: string,
  operation: 'SOURCE' | 'DESTINATION' | 'APPROVE' | 'SHIP' | 'RECEIVE') {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  const transfer = await db.stockTransfer.findFirst({ where: { tenantId, id: transferId },
    select: { legalEntityId: true, fromBranchId: true, toBranchId: true } })
  if (!transfer) throw new RpcFault('INVALID_REQUEST')
  const branchId = operation === 'DESTINATION' || operation === 'RECEIVE' ?
    transfer.toBranchId : transfer.fromBranchId
  const actor = await authorizeInventoryOperation(context,
    INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, transfer.legalEntityId, branchId)
  if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  if (operation === 'SHIP' || operation === 'RECEIVE') {
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_POST,
      transfer.legalEntityId, branchId)
  }
  if (operation === 'APPROVE') {
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.APPROVAL_APPLY,
      transfer.legalEntityId, branchId)
  }
  return actor
}

async function transact<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await connectDatabase()
  try {
    return await db.$transaction(operation,
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    throw error
  }
}

export const inventoryTransfersService = {
  async list(context: RpcContext, input: InventoryTransferListRequest): Promise<InventoryTransferListResult> {
    if (!isInventoryTransferListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId, legalEntityId: input.legalEntityId,
      ...(input.direction === 'OUTBOUND' ? { fromBranchId: input.branchId,
        fromWarehouseId: input.warehouseId } : { toBranchId: input.branchId,
        toWarehouseId: input.warehouseId }),
      ...(input.status ? { status: input.status } : {}) }
    const [total, rows] = await Promise.all([
      db.stockTransfer.count({ where }), db.stockTransfer.findMany({ where,
        select: transferSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(transferToRecord), total, page: input.page,
      pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
  },
  async get(context: RpcContext, input: InventoryTransferIdRequest): Promise<InventoryTransferRecord | null> {
    if (!isInventoryTransferIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const row = await getVisibleTransfer(context, input.transferId)
    return row ? transferToRecord(row) : null
  },
  async lines(context: RpcContext, input: InventoryTransferLineListRequest): Promise<InventoryTransferLineListResult> {
    if (!isInventoryTransferLineListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const transfer = await getVisibleTransfer(context, input.transferId)
    if (!transfer) throw new RpcFault('INVALID_REQUEST')
    const db = await connectDatabase()
    const where = { tenantId: transfer.tenantId, legalEntityId: transfer.legalEntityId,
      stockTransferId: transfer.id }
    const [total, rows] = await Promise.all([
      db.stockTransferLine.count({ where }), db.stockTransferLine.findMany({ where,
        select: transferLineSelect, orderBy: [{ lineNumber: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(transferLineToRecord), total, page: input.page,
      pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
  },
  async create(context: RpcContext, input: InventoryTransferCreateRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeInventoryOperation(context,
      INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, input.legalEntityId, input.fromBranchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
      input.legalEntityId, input.toBranchId)
    return transact((tx) => createInventoryTransfer(tx, actor, input))
  },
  async addLine(context: RpcContext, input: InventoryTransferAddLineRequest): Promise<InventoryTransferLineRecord> {
    if (!isInventoryTransferAddLineRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizedTransferActor(context, input.transferId, 'SOURCE')
    return transact((tx) => addInventoryTransferLine(tx, actor, input))
  },
  async submit(context: RpcContext, input: InventoryTransferVersionRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferVersionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizedTransferActor(context, input.transferId, 'SOURCE')
    return transact((tx) => submitInventoryTransfer(tx, actor,
      input.transferId, input.expectedVersion))
  },
  async approve(context: RpcContext, input: InventoryTransferVersionRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferVersionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor: AuthorizedInventoryActor = await authorizedTransferActor(context,
      input.transferId, 'APPROVE')
    return transact((tx) => approveInventoryTransfer(tx, actor,
      input.transferId, input.expectedVersion))
  },
  async ship(context: RpcContext, input: InventoryTransferShipRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferShipRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizedTransferActor(context, input.transferId, 'SHIP')
    return transact((tx) => shipApprovedInventoryTransfer(tx, actor, input))
  },
  async receive(context: RpcContext, input: InventoryTransferReceiveRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferReceiveRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizedTransferActor(context, input.transferId, 'RECEIVE')
    return transact((tx) => receivePostedInventoryTransfer(tx, actor, input))
  }
}
