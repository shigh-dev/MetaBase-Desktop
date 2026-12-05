// src/main/modules/inventory/inventory.adjustments.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockAdjustmentListRequest, isStockAdjustmentIdRequest } from '../../../shared/contracts/stock-adjustments-counts'
import type { StockAdjustmentListRequest, StockAdjustmentIdRequest,
  StockAdjustmentListResult, StockAdjustmentRecord } from '../../../shared/contracts/stock-adjustments-counts'
import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'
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
    return db.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.findFirst({ where: { tenantId,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        id: input.warehouseId }, select: { id: true } })
      if (!warehouse) throw new RpcFault('INVALID_REQUEST')
      const where = { tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, warehouseId: input.warehouseId,
        ...(input.status ? { status: input.status } : {}),
        ...(input.reason ? { reason: input.reason } : {}) }
      const { total, rows: items } = await readInventoryPage(
        input,
        (skip, take) => tx.stockAdjustment.findMany({ where, select: adjustmentSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip, take }),
        () => tx.stockAdjustment.count({ where })
      )
      return { items: items.map(adjustmentToRecord), page: input.page, pageSize: input.pageSize,
        total, totalPages: Math.ceil(total / input.pageSize) }
    })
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
