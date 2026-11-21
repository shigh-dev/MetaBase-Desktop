import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation, RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import {
  INVENTORY_TRANSFER_SHIPMENTS_METHOD,
  isInventoryTransferShipmentListRequest
} from '../../../shared/contracts/inventory-shipments'
import type {
  InventoryTransferShipmentListRequest,
  InventoryTransferShipmentListResult,
  InventoryTransferShipmentRecord
} from '../../../shared/contracts/inventory-shipments'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { INVENTORY_PERMISSIONS, authorizeInventoryOperation } from './inventory.permission-definitions'
import { inventoryReadTenant } from './inventory.movements.service'

/** Return only posted shipments of a transfer visible to this session's source or destination branch. */
async function listAuthorizedTransferShipments(
  context: RpcContext,
  input: InventoryTransferShipmentListRequest
): Promise<InventoryTransferShipmentListResult> {
  if (!isInventoryTransferShipmentListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  const transfer = await db.stockTransfer.findFirst({
    where: { tenantId, id: input.transferId },
    select: { id: true, legalEntityId: true, fromBranchId: true, toBranchId: true }
  })
  if (!transfer) throw new RpcFault('INVALID_REQUEST')
  let authorized = false
  for (const branchId of new Set([transfer.fromBranchId, transfer.toBranchId])) {
    try {
      const actor = await authorizeInventoryOperation(context,
        INVENTORY_PERMISSIONS.TRANSFERS_VIEW, transfer.legalEntityId, branchId)
      if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
      authorized = true
      break
    } catch (error: unknown) {
      if (!(error instanceof RpcFault && error.code === 'ACCESS_DENIED')) throw error
    }
  }
  if (!authorized) throw new RpcFault('INVALID_REQUEST')
  const where = {
    tenantId, legalEntityId: transfer.legalEntityId,
    stockTransferId: transfer.id,
    status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] as Array<'POSTED' | 'IN_TRANSIT' | 'DELIVERED'> }
  }
  const [total, shipments] = await Promise.all([
    db.stockTransferShipment.count({ where }),
    db.stockTransferShipment.findMany({
      where,
      select: {
        id: true, stockTransferId: true, stockTransferLineId: true,
        shipmentLineKey: true, status: true, quantityScaled: true,
        quantityScale: true, postedAt: true, shippedAt: true
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize
    })
  ])
  const received = shipments.length ? await db.stockTransferReceipt.groupBy({
    by: ['sourceShipmentId'],
    where: {
      tenantId,
      stockTransferId: transfer.id,
      status: 'POSTED',
      sourceShipmentId: { in: shipments.map((row) => row.id) }
    },
    _sum: { acceptedQuantityScaled: true }
  }) : []
  const receivedById = new Map(received.map((entry) => [
    entry.sourceShipmentId, entry._sum.acceptedQuantityScaled ?? 0n
  ]))
  const items: InventoryTransferShipmentRecord[] = shipments.map((row) => {
    const consumed = receivedById.get(row.id) ?? 0n
    if (consumed < 0n || consumed > row.quantityScaled) throw new RpcFault('CONFLICT')
    if (row.status !== 'POSTED' && row.status !== 'IN_TRANSIT' && row.status !== 'DELIVERED') {
      throw new RpcFault('CONFLICT')
    }
    return {
      id: row.id,
      stockTransferId: row.stockTransferId,
      stockTransferLineId: row.stockTransferLineId,
      shipmentLineKey: row.shipmentLineKey,
      status: row.status,
      quantityScaled: row.quantityScaled.toString(),
      receivedQuantityScaled: consumed.toString(),
      remainingQuantityScaled: (row.quantityScaled - consumed).toString(),
      quantityScale: row.quantityScale,
      postedAt: row.postedAt?.toISOString() ?? null,
      shippedAt: row.shippedAt?.toISOString() ?? null
    }
  })
  return { items, page: input.page, pageSize: input.pageSize, total,
    totalPages: Math.ceil(total / input.pageSize) }
}

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: INVENTORY_TRANSFER_SHIPMENTS_METHOD,
    access: 'session',
    policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isInventoryTransferShipmentListRequest,
    handle: (context, input) => listAuthorizedTransferShipments(context, input)
  })
]

export default operations
