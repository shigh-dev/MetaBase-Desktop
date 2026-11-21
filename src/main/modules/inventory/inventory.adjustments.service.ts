import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockAdjustmentListRequest, isStockAdjustmentIdRequest } from '../../../shared/contracts/stock-adjustments-counts'
import type { StockAdjustmentListRequest, StockAdjustmentIdRequest,
  StockAdjustmentListResult, StockAdjustmentRecord } from '../../../shared/contracts/stock-adjustments-counts'
import { inventoryReadTenant } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { adjustmentSelect, adjustmentToRecord } from './inventory.adjustments.data'

export const inventoryAdjustmentsService = {
  async list(context: RpcContext, input: StockAdjustmentListRequest): Promise<StockAdjustmentListResult> {
    if (!isStockAdjustmentListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.ADJUSTMENTS_VIEW,
      input.legalEntityId, input.branchId)
    if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const warehouse = await db.warehouse.findFirst({ where: { tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.warehouseId }, select: { id: true } })
    if (!warehouse) throw new RpcFault('INVALID_REQUEST')
    const where = { tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, warehouseId: input.warehouseId,
      ...(input.status ? { status: input.status } : {}),
      ...(input.reason ? { reason: input.reason } : {}) }
    const [total, items] = await Promise.all([
      db.stockAdjustment.count({ where }),
      db.stockAdjustment.findMany({ where, select: adjustmentSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: items.map(adjustmentToRecord), page: input.page, pageSize: input.pageSize,
      total, totalPages: Math.ceil(total / input.pageSize) }
  },
  async get(context: RpcContext, input: StockAdjustmentIdRequest): Promise<StockAdjustmentRecord | null> {
    if (!isStockAdjustmentIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const db = await connectDatabase()
    const row = await db.stockAdjustment.findFirst({ where: { tenantId, id: input.adjustmentId },
      select: adjustmentSelect })
    if (!row) return null
    try {
      const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.ADJUSTMENTS_VIEW,
        row.legalEntityId, row.branchId)
      if (actor.tenantId !== tenantId) return null
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return null
      throw error
    }
    return adjustmentToRecord(row)
  }
}
