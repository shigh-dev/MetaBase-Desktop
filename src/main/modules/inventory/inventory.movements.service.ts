import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import { isStockMovementIdRequest, isStockMovementListRequest } from '../../../shared/contracts/stock-movements'
import type { StockMovementIdRequest, StockMovementListRequest,
  StockMovementListResult, StockMovementRecord } from '../../../shared/contracts/stock-movements'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { movementSelect, movementToRecord } from './inventory.movements.data'

export async function inventoryReadTenant(context: RpcContext): Promise<string> {
  if (context.principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
  const principal = context.principal
  const session = await authSessionService.requireAuthenticated(context.senderId)
  if (session.userId !== principal.userId || session.tenantId !== principal.tenantId ||
    session.deviceId !== principal.deviceId || session.sessionId !== principal.sessionId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  return principal.tenantId
}

export const inventoryMovementsService = {
  async list(context: RpcContext, input: StockMovementListRequest): Promise<StockMovementListResult> {
    if (!isStockMovementListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId, input.branchId)
    if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const warehouse = await db.warehouse.findFirst({
      where: { tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        id: input.warehouseId }, select: { id: true }
    })
    if (!warehouse) throw new RpcFault('INVALID_REQUEST')
    const where = {
      tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      warehouseId: input.warehouseId,
      ...(input.productId ? { productId: input.productId } : {}),
      ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
      ...(input.movementType ? { movementType: input.movementType } : {}),
      ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      ...(input.from || input.through ? { postedAt: {
        ...(input.from ? { gte: new Date(input.from) } : {}),
        ...(input.through ? { lte: new Date(input.through) } : {})
      } } : {})
    }
    const [total, rows] = await Promise.all([
      db.stockMovement.count({ where }),
      db.stockMovement.findMany({ where, select: movementSelect,
        orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(movementToRecord), page: input.page,
      pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) }
  },

  async get(context: RpcContext, input: StockMovementIdRequest): Promise<StockMovementRecord | null> {
    if (!isStockMovementIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const db = await connectDatabase()
    const row = await db.stockMovement.findFirst({
      where: { tenantId, id: input.movementId }, select: movementSelect
    })
    if (!row) return null
    try {
      const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
        row.legalEntityId, row.branchId)
      if (actor.tenantId !== tenantId) return null
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return null
      throw error
    }
    return movementToRecord(row)
  }
}
