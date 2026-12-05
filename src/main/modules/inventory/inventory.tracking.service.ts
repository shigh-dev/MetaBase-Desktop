// src/main/modules/inventory/inventory.tracking.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockLotListRequest, isStockLotIdRequest,
  isSerialNumberListRequest, isSerialNumberIdRequest } from '../../../shared/contracts/stock-tracking'
import type { StockLotListRequest, StockLotIdRequest, StockLotListResult, StockLotRecord,
  SerialNumberListRequest, SerialNumberIdRequest, SerialNumberListResult, SerialNumberRecord } from '../../../shared/contracts/stock-tracking'
import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { lotSelect, lotToRecord, serialSelect, serialToRecord } from './inventory.tracking.data'

async function readScope(context: RpcContext, scope: {
  legalEntityId: string; branchId: string; warehouseId: string
}): Promise<string> {
  const tenantId = await inventoryReadTenant(context)
  const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRACKING_VIEW,
    scope.legalEntityId, scope.branchId)
  if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  const warehouse = await db.warehouse.findFirst({
    where: { tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, id: scope.warehouseId }, select: { id: true }
  })
  if (!warehouse) throw new RpcFault('INVALID_REQUEST')
  return tenantId
}

export const inventoryTrackingService = {
  async listLots(context: RpcContext, input: StockLotListRequest): Promise<StockLotListResult> {
    if (!isStockLotListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await readScope(context, input)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const where = {
        tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        warehouseId: input.warehouseId,
        ...(input.productId ? { productId: input.productId } : {}),
        ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.qualityStatus ? { qualityStatus: input.qualityStatus } : {})
      }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockLot.findMany({ where, select: lotSelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip, take }),
        () => tx.stockLot.count({ where })
      )
      return { items: rows.map(lotToRecord), page: input.page, pageSize: input.pageSize,
        total, totalPages: Math.ceil(total / input.pageSize) }
    })
  },
  async getLot(context: RpcContext, input: StockLotIdRequest): Promise<StockLotRecord | null> {
    if (!isStockLotIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await readScope(context, input)
    const db = await connectDatabase()
    const row = await db.stockLot.findFirst({ where: { tenantId, id: input.lotId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      warehouseId: input.warehouseId }, select: lotSelect })
    return row ? lotToRecord(row) : null
  },
  async listSerials(context: RpcContext, input: SerialNumberListRequest): Promise<SerialNumberListResult> {
    if (!isSerialNumberListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await readScope(context, input)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const where = {
        tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        warehouseId: input.warehouseId,
        ...(input.productId ? { productId: input.productId } : {}),
        ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
        ...(input.lotId ? { lotId: input.lotId } : {}),
        ...(input.status ? { status: input.status } : {})
      }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.serialNumber.findMany({ where, select: serialSelect,
          orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
          skip, take }),
        () => tx.serialNumber.count({ where })
      )
      return { items: rows.map(serialToRecord), page: input.page, pageSize: input.pageSize,
        total, totalPages: Math.ceil(total / input.pageSize) }
    })
  },
  async getSerial(context: RpcContext, input: SerialNumberIdRequest): Promise<SerialNumberRecord | null> {
    if (!isSerialNumberIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await readScope(context, input)
    const db = await connectDatabase()
    const row = await db.serialNumber.findFirst({ where: {
      tenantId, id: input.serialNumberId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      warehouseId: input.warehouseId
    }, select: serialSelect })
    return row ? serialToRecord(row) : null
  }
}
