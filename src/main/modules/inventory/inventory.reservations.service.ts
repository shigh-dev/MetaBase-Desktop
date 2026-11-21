import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockReservationListRequest, isStockReservationIdRequest,
  isStockAllocationListRequest } from '../../../shared/contracts/stock-reservations'
import type { StockReservationListRequest, StockReservationIdRequest,
  StockReservationListResult, StockReservationRecord,
  StockAllocationListRequest, StockAllocationListResult } from '../../../shared/contracts/stock-reservations'
import { inventoryReadTenant } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { reservationSelect, reservationToRecord,
  allocationSelect, allocationToRecord } from './inventory.reservations.data'

async function authorizeScopedRead(context: RpcContext, legalEntityId: string,
  branchId: string, warehouseId: string): Promise<string> {
  const tenantId = await inventoryReadTenant(context)
  const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_VIEW,
    legalEntityId, branchId)
  if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  const wh = await db.warehouse.findFirst({ where: {
    tenantId, legalEntityId, branchId, id: warehouseId
  }, select: { id: true } })
  if (!wh) throw new RpcFault('INVALID_REQUEST')
  return tenantId
}

export const inventoryReservationsService = {
  async list(context: RpcContext, input: StockReservationListRequest): Promise<StockReservationListResult> {
    if (!isStockReservationListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await authorizeScopedRead(context, input.legalEntityId,
      input.branchId, input.warehouseId)
    const db = await connectDatabase()
    const where = {
      tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      warehouseId: input.warehouseId,
      ...(input.productId ? { productId: input.productId } : {}),
      ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.sourceType ? { sourceType: input.sourceType } : {})
    }
    const [total, rows] = await Promise.all([
      db.stockReservation.count({ where }), db.stockReservation.findMany({
        where, select: reservationSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize
      })
    ])
    return { items: rows.map(reservationToRecord), page: input.page, pageSize: input.pageSize,
      total, totalPages: Math.ceil(total / input.pageSize) }
  },
  async get(context: RpcContext, input: StockReservationIdRequest): Promise<StockReservationRecord | null> {
    if (!isStockReservationIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const db = await connectDatabase()
    const row = await db.stockReservation.findFirst({ where: { tenantId, id: input.reservationId },
      select: reservationSelect })
    if (!row) return null
    try {
      const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_VIEW,
        row.legalEntityId, row.branchId)
      if (actor.tenantId !== tenantId) return null
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return null
      throw error
    }
    return reservationToRecord(row)
  },
  async listAllocations(context: RpcContext,
    input: StockAllocationListRequest): Promise<StockAllocationListResult> {
    if (!isStockAllocationListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await authorizeScopedRead(context, input.legalEntityId,
      input.branchId, input.warehouseId)
    const db = await connectDatabase()
    const where = {
      tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      warehouseId: input.warehouseId,
      ...(input.productId ? { productId: input.productId } : {}),
      ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
      ...(input.status ? { status: input.status } : {})
    }
    const [total, rows] = await Promise.all([
      db.stockAllocation.count({ where }), db.stockAllocation.findMany({
        where, select: allocationSelect, orderBy: [{ allocatedAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize
      })
    ])
    return { items: rows.map(allocationToRecord), page: input.page, pageSize: input.pageSize,
      total, totalPages: Math.ceil(total / input.pageSize) }
  }
}
