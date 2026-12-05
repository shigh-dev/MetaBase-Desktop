// src/main/modules/inventory/inventory.transfers.service.ts
import { createHash } from 'node:crypto'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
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
  InventoryTransferRecord, InventoryTransferLineRecord, InventoryTransferSource,
  InventoryTransferOptionsRequest, InventoryTransferOptionsResult, InventoryTransferPreview,
  InventoryLocalTransferRequest, InventoryLocalReceiveRequest
} from '../../../shared/contracts/inventory-transfers'
import {
  isInventoryTransferListRequest, isInventoryTransferIdRequest,
  isInventoryTransferLineListRequest, isInventoryTransferCreateRequest,
  isInventoryTransferAddLineRequest, isInventoryTransferVersionRequest,
  isInventoryTransferShipRequest, isInventoryTransferReceiveRequest, isInventoryTransferSource,
  isInventoryTransferOptionsRequest, isInventoryLocalTransferRequest, isInventoryLocalReceiveRequest,
  decimalTransferQuantity, MAX_LOCAL_TRANSFER_LINES
} from '../../../shared/contracts/inventory-transfers'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'
import { transferSelect, transferLineSelect, transferToRecord, transferLineToRecord } from './inventory.transfers.data'
import { createInventoryTransfer, addInventoryTransferLine,
  submitInventoryTransfer, approveInventoryTransfer, allocateTransferCode, findActiveTransferWarehouses } from './inventory.transfers.workflow'
import { shipApprovedInventoryTransfer, receivePostedInventoryTransfer } from './inventory.transfers.posting'

import { assertLocalTransferOwner } from './inventory.transfers.approval'

type Tx = Prisma.TransactionClient

async function getVisibleTransfer(context: RpcContext, transferId: string) {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  const transfer = await db.stockTransfer.findFirst({ where: { tenantId, id: transferId },
    select: transferSelect })
  if (!transfer) return null
  try {
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
      transfer.legalEntityId, transfer.fromBranchId)
    if (actor.tenantId !== tenantId) return null
  } catch (err: unknown) {
    if (!(err instanceof RpcFault && err.code === 'ACCESS_DENIED')) throw err
    try {
      const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
        transfer.legalEntityId, transfer.toBranchId)
      if (actor.tenantId !== tenantId) return null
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
    select: { legalEntityId: true, fromBranchId: true, toBranchId: true, requiresApproval: true } })
  if (!transfer) throw new RpcFault('INVALID_REQUEST')
  if (!transfer.requiresApproval) throw new RpcFault('ACCESS_DENIED')
  const branchId = operation === 'DESTINATION' || operation === 'RECEIVE' ?
    transfer.toBranchId : transfer.fromBranchId
  const actor = await authorizeInventoryOperation(context,
    INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, transfer.legalEntityId, branchId)
  if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  if (operation === 'SHIP' || operation === 'RECEIVE') {
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_POST,
      transfer.legalEntityId, branchId))
  }
  if (operation === 'APPROVE') {
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.APPROVAL_APPLY,
      transfer.legalEntityId, branchId))
  }
  return actor
}

async function transact<T>(operation: (tx: Tx) => Promise<T>, timeout = 5_000): Promise<T> {
  const db = await connectDatabase()
  try {
    return await db.$transaction(operation,
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout })
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    throw error
  }
}

function sameActor(actor: AuthorizedInventoryActor, other: AuthorizedInventoryActor): void {
  if (actor.tenantId !== other.tenantId || actor.userId !== other.userId ||
    actor.membershipId !== other.membershipId || actor.sessionId !== other.sessionId ||
    actor.deviceId !== other.deviceId) throw new RpcFault('ACCESS_DENIED')
}

async function localActor(context: RpcContext, source: InventoryTransferSource & { toBranchId?: string }) {
  const tenantId = await inventoryReadTenant(context)
  const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_LOCAL,
    source.legalEntityId, source.fromBranchId)
  if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  sameActor(actor, await authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' }))
  for (const branch of new Set([source.fromBranchId, source.toBranchId ?? source.fromBranchId])) {
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_LOCAL,
      source.legalEntityId, branch))
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
      source.legalEntityId, branch))
  }
  return actor
}

async function simpleWarehouse(tx: Tx, actor: AuthorizedInventoryActor, legalEntityId: string,
  branchId: string, warehouseId: string, receiving: boolean) {
  const row = await tx.warehouse.findFirst({ where: { tenantId: actor.tenantId, legalEntityId, branchId,
    id: warehouseId, status: 'ACTIVE', archivedAt: null, allowTransfers: true,
    isVirtualWarehouse: false, isQuarantineWarehouse: false, requireLocationTracking: false,
    requireBinTracking: false, ...(receiving ? { allowReceiving: true } : { allowShipping: true }) },
    select: { id: true } })
  if (!row) throw new RpcFault('INVALID_REQUEST')
}

function availableStockWhere(actor: AuthorizedInventoryActor, input: InventoryTransferSource): Prisma.StockBalanceWhereInput {
  return { tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.fromBranchId,
    warehouseId: input.fromWarehouseId, status: 'CURRENT', availableQuantityScaled: { gt: 0n },
    storageLocationId: null, storageBinId: null, lotId: null,
    product: { status: 'ACTIVE', archivedAt: null, kind: 'STOCK_ITEM', trackInventory: true,
      trackLots: false, trackSerialNumbers: false, requiresExpiryDate: false },
    variant: { status: 'ACTIVE', archivedAt: null },
    unit: { status: 'ACTIVE', archivedAt: null, OR: [{ tenantId: null }, { tenantId: actor.tenantId }] } }
}

function fingerprint(input: InventoryLocalTransferRequest): string {
  const normalized = [input.legalEntityId, input.fromBranchId, input.fromWarehouseId,
    input.toBranchId, input.toWarehouseId, input.mode, input.description ?? null,
    input.lines.map(line => [line.balanceId, line.quantity]).sort((a, b) => a[0].localeCompare(b[0]))]
  return `LOCAL_TRANSFER_V1:${createHash('sha256').update(JSON.stringify(normalized)).digest('hex')}`
}

function localDocument(row: { id: string; requiresApproval: boolean; correlationId: string | null;
  approvalReference: string | null }): boolean {
  return !row.requiresApproval && /^LOCAL_TRANSFER_V1:[a-f0-9]{64}$/.test(row.correlationId ?? '') &&
    row.approvalReference === `LOCAL_OWNER:${row.id}`
}

async function receiveAll(tx: Tx, actor: AuthorizedInventoryActor, transfer: InventoryTransferRecord) {
  const shipments = await tx.stockTransferShipment.findMany({ where: { tenantId: actor.tenantId,
    legalEntityId: transfer.legalEntityId, stockTransferId: transfer.id,
    status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] } },
    orderBy: { id: 'asc' }, take: MAX_LOCAL_TRANSFER_LINES + 1,
    select: { id: true, quantityScaled: true, sourceStockMovementId: true } })
  if (shipments.length !== transfer.shipmentCount || shipments.length !== transfer.approvedLineCount ||
    shipments.length > MAX_LOCAL_TRANSFER_LINES || shipments.some(row => !row.sourceStockMovementId)) {
    throw new RpcFault('CONFLICT')
  }
  let current = transfer
  for (const shipment of shipments) {
    const receipts = await tx.stockTransferReceipt.aggregate({ where: { tenantId: actor.tenantId,
      legalEntityId: transfer.legalEntityId, stockTransferId: transfer.id, sourceShipmentId: shipment.id,
      status: 'POSTED' }, _sum: { acceptedQuantityScaled: true } })
    const remaining = shipment.quantityScaled - (receipts._sum.acceptedQuantityScaled ?? 0n)
    if (remaining < 0n) throw new RpcFault('CONFLICT')
    if (remaining === 0n) continue
    current = await receivePostedInventoryTransfer(tx, actor, { transferId: transfer.id,
      expectedVersion: current.version, shipmentId: shipment.id,
      receiptLineKey: `LOCAL-R-${shipment.id}`, acceptedQuantityScaled: remaining.toString() })
  }
  if (current.status !== 'RECEIVED' || current.receivedLineCount !== current.approvedLineCount) {
    throw new RpcFault('CONFLICT')
  }
  return current
}

export const inventoryTransfersService = {
  async preview(context: RpcContext, input: InventoryTransferSource): Promise<InventoryTransferPreview> {
    if (!isInventoryTransferSource(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await localActor(context, input)
    return transact(async tx => {
      await assertLocalTransferOwner(tx, actor, { ...input, toBranchId: input.fromBranchId })
      await simpleWarehouse(tx, actor, input.legalEntityId, input.fromBranchId, input.fromWarehouseId, false)
      return { ...input, transferCode: await allocateTransferCode(tx, actor.tenantId, input.legalEntityId, input.fromBranchId) }
    })
  },
  async options(context: RpcContext, input: InventoryTransferOptionsRequest): Promise<InventoryTransferOptionsResult> {
    if (!isInventoryTransferOptionsRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await localActor(context, input)
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.fromBranchId))
    return transact(async tx => {
      await assertLocalTransferOwner(tx, actor, { ...input, toBranchId: input.fromBranchId })
      await simpleWarehouse(tx, actor, input.legalEntityId, input.fromBranchId, input.fromWarehouseId, false)
      const term = input.search?.trim()
      const where: Prisma.StockBalanceWhereInput = { AND: [availableStockWhere(actor, input),
        ...(term ? [{ product: { OR: [{ name: { contains: term } }, { code: { contains: term } }] } }] : [])] }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockBalance.findMany({ where,
          select: { id: true, productId: true, productVariantId: true, unitId: true,
            availableQuantityScaled: true, quantityScale: true,
            product: { select: { name: true, code: true } },
            variant: { select: { name: true, displayName: true } },
            unit: { select: { name: true, code: true } } },
          orderBy: [{ productId: 'asc' }, { id: 'asc' }],
          skip, take }),
        () => tx.stockBalance.count({ where })
      )
      return { items: rows.map(row => ({ balanceId: row.id, productId: row.productId,
        productVariantId: row.productVariantId, unitId: row.unitId,
        productName: row.product.name, productCode: row.product.code,
        variantName: row.variant.displayName ?? row.variant.name,
        unitName: row.unit.name, unitCode: row.unit.code,
        availableQuantityScaled: row.availableQuantityScaled.toString(), quantityScale: row.quantityScale })),
        total, page: input.page, pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
    })
  },
  async localExecute(context: RpcContext, input: InventoryLocalTransferRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryLocalTransferRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await localActor(context, input)
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.fromBranchId))
    return transact(async tx => {
      await assertLocalTransferOwner(tx, actor, input)
      const key = fingerprint(input)
      const previous = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
        fromBranchId: input.fromBranchId, idempotencyKey: input.idempotencyKey } })
      if (previous) {
        if (!localDocument(previous) || previous.correlationId !== key || previous.createdById !== actor.userId ||
          !['IN_TRANSIT', 'RECEIVED'].includes(previous.status) ||
          (input.mode === 'DIRECT' && previous.status !== 'RECEIVED')) throw new RpcFault('CONFLICT')
        return transferToRecord(previous)
      }
      await findActiveTransferWarehouses(tx, actor.tenantId, input.legalEntityId, input.fromBranchId,
        input.fromWarehouseId, input.toBranchId, input.toWarehouseId)
      await simpleWarehouse(tx, actor, input.legalEntityId, input.fromBranchId, input.fromWarehouseId, false)
      await simpleWarehouse(tx, actor, input.legalEntityId, input.toBranchId, input.toWarehouseId, true)
      const balances = await tx.stockBalance.findMany({ where: { AND: [availableStockWhere(actor, input),
        { id: { in: input.lines.map(line => line.balanceId) } }] },
        select: { id: true, productId: true, productVariantId: true, unitId: true,
          availableQuantityScaled: true, quantityScale: true } })
      if (balances.length !== input.lines.length) throw new RpcFault('CONFLICT')
      const seen = new Set<string>()
      const lines: InventoryTransferAddLineRequest[] = []
      let current = await createInventoryTransfer(tx, actor, {
        legalEntityId: input.legalEntityId, fromBranchId: input.fromBranchId, fromWarehouseId: input.fromWarehouseId,
        toBranchId: input.toBranchId, toWarehouseId: input.toWarehouseId, idempotencyKey: input.idempotencyKey,
        ...(input.description !== undefined ? { description: input.description } : {}) }, key)
      for (const line of input.lines) {
        const balance = balances.find(row => row.id === line.balanceId)
        if (!balance) throw new RpcFault('CONFLICT')
        const dimension = `${balance.productId}:${balance.productVariantId}:${balance.unitId}`
        if (seen.has(dimension)) throw new RpcFault('CONFLICT')
        seen.add(dimension)
        const assignments = await tx.productUnit.findMany({ where: { tenantId: actor.tenantId,
          productId: balance.productId, unitId: balance.unitId, status: 'ACTIVE', archivedAt: null,
          isStockUnit: true, OR: [{ productVariantId: balance.productVariantId }, { productVariantId: null }] },
          select: { productVariantId: true, quantityScale: true }, take: 3 })
        const exact = assignments.filter(row => row.productVariantId === balance.productVariantId)
        const applicable = exact.length ? exact : assignments.filter(row => row.productVariantId === null)
        if (applicable.length !== 1 || assignments.length > 2 || !Number.isInteger(balance.quantityScale) || balance.quantityScale < 0 || balance.quantityScale > 18) {
          throw new RpcFault('CONFLICT')
        }
        const scale = applicable[0].quantityScale
        const qty = decimalTransferQuantity(line.quantity, scale)
        if (!qty || BigInt(qty) * 10n ** BigInt(balance.quantityScale) >
          balance.availableQuantityScaled * 10n ** BigInt(scale)) throw new RpcFault('INVALID_REQUEST')
        lines.push({ transferId: current.id, expectedVersion: current.version + lines.length,
          lineKey: `LOCAL-L-${lines.length + 1}`, productId: balance.productId,
          productVariantId: balance.productVariantId, unitId: balance.unitId,
          quantityScaled: qty, quantityScale: scale })
      }
      const postedLines: InventoryTransferLineRecord[] = []
      for (const line of lines) postedLines.push(await addInventoryTransferLine(tx, actor, line))
      current = await submitInventoryTransfer(tx, actor, current.id, current.version + lines.length)
      current = await approveInventoryTransfer(tx, actor, current.id, current.version, true)
      for (const line of postedLines) {
        current = await shipApprovedInventoryTransfer(tx, actor, { transferId: current.id,
          expectedVersion: current.version, transferLineId: line.id, shipmentLineKey: `LOCAL-S-${line.id}`,
          quantityScaled: line.requestedQuantityScaled })
      }
      if (current.status !== 'IN_TRANSIT' || current.shippedLineCount !== lines.length) throw new RpcFault('CONFLICT')
      return input.mode === 'DIRECT' ? receiveAll(tx, actor, current) : current
    }, 30_000)
  },
  async localReceive(context: RpcContext, input: InventoryLocalReceiveRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryLocalReceiveRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const db = await connectDatabase()
    const prior = await db.stockTransfer.findFirst({ where: { tenantId, id: input.transferId } })
    if (!prior || !localDocument(prior)) throw new RpcFault('INVALID_REQUEST')
    const actor = await localActor(context, prior)
    return transact(async tx => {
      const row = await tx.stockTransfer.findFirst({ where: { tenantId, id: input.transferId,
        legalEntityId: prior.legalEntityId, fromBranchId: prior.fromBranchId, toBranchId: prior.toBranchId,
        fromWarehouseId: prior.fromWarehouseId, toWarehouseId: prior.toWarehouseId } })
      if (!row || !localDocument(row)) throw new RpcFault('CONFLICT')
      await assertLocalTransferOwner(tx, actor, row)
      if (row.status === 'RECEIVED') return transferToRecord(row)
      if (row.version !== input.expectedVersion || !['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(row.status) ||
        row.shippedLineCount !== row.approvedLineCount) throw new RpcFault('CONFLICT')
      await findActiveTransferWarehouses(tx, actor.tenantId, row.legalEntityId, row.fromBranchId,
        row.fromWarehouseId, row.toBranchId, row.toWarehouseId)
      await simpleWarehouse(tx, actor, row.legalEntityId, row.toBranchId, row.toWarehouseId, true)
      return receiveAll(tx, actor, transferToRecord(row))
    }, 30_000)
  },
  async list(context: RpcContext, input: InventoryTransferListRequest): Promise<InventoryTransferListResult> {
    if (!isInventoryTransferListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_VIEW,
      input.legalEntityId, input.branchId)
    if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const where = { tenantId, legalEntityId: input.legalEntityId,
        ...(input.direction === 'OUTBOUND' ? { fromBranchId: input.branchId,
          fromWarehouseId: input.warehouseId } : { toBranchId: input.branchId,
          toWarehouseId: input.warehouseId }),
        ...(input.status ? { status: input.status } : {}) }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockTransfer.findMany({ where,
          select: transferSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip, take }),
        () => tx.stockTransfer.count({ where })
      )
      return { items: rows.map(transferToRecord), total, page: input.page,
        pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
    })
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
    return db.$transaction(async (tx) => {
      const where = { tenantId: transfer.tenantId, legalEntityId: transfer.legalEntityId,
        stockTransferId: transfer.id }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockTransferLine.findMany({ where,
          select: transferLineSelect, orderBy: [{ lineNumber: 'asc' }, { id: 'asc' }],
          skip, take }),
        () => tx.stockTransferLine.count({ where })
      )
      return { items: rows.map(transferLineToRecord), total, page: input.page,
        pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
    })
  },
  async create(context: RpcContext, input: InventoryTransferCreateRequest): Promise<InventoryTransferRecord> {
    if (!isInventoryTransferCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeInventoryOperation(context,
      INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, input.legalEntityId, input.fromBranchId)
    sameActor(actor, await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
      input.legalEntityId, input.toBranchId))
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
