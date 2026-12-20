// src/main/modules/inventory/inventory.balances.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockBalanceIdRequest, isStockBalanceListRequest } from '../../../shared/contracts/stock-balances'
import type { StockBalanceIdRequest, StockBalanceListRequest,
  StockBalanceListResult, StockBalanceRecord } from '../../../shared/contracts/stock-balances'
import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'

const balanceSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true,
  warehouseId: true, storageLocationId: true, storageBinId: true,
  productId: true, productVariantId: true, unitId: true, lotId: true,
  balanceKey: true, status: true, quantityScale: true,
  onHandQuantityScaled: true, reservedQuantityScaled: true,
  availableQuantityScaled: true, quarantinedQuantityScaled: true,
  damagedQuantityScaled: true, lastMovementId: true,
  lastMovementEventId: true, sourceEventWatermark: true,
  sourceMovementCount: true, projectionVersion: true,
  calculationVersion: true, calculatedAt: true
} as const satisfies Prisma.StockBalanceSelect

type BalanceRow = Prisma.StockBalanceGetPayload<{ select: typeof balanceSelect }>

function toBalanceRecord(row: BalanceRow): StockBalanceRecord {
  return {
    id: row.id, tenantId: row.tenantId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, storageLocationId: row.storageLocationId,
    storageBinId: row.storageBinId, productId: row.productId,
    productVariantId: row.productVariantId, unitId: row.unitId,
    lotId: row.lotId, balanceKey: row.balanceKey,
    status: row.status, quantityScale: row.quantityScale,
    onHandQuantityScaled: row.onHandQuantityScaled.toString(),
    reservedQuantityScaled: row.reservedQuantityScaled.toString(),
    availableQuantityScaled: row.availableQuantityScaled.toString(),
    quarantinedQuantityScaled: row.quarantinedQuantityScaled.toString(),
    damagedQuantityScaled: row.damagedQuantityScaled.toString(),
    inventoryValueMinor: null,
    valuationCurrencyCode: null,
    lastMovementId: row.lastMovementId,
    lastMovementEventId: row.lastMovementEventId,
    sourceEventWatermark: row.sourceEventWatermark,
    sourceMovementCount: row.sourceMovementCount.toString(),
    projectionVersion: row.projectionVersion,
    calculationVersion: row.calculationVersion,
    calculatedAt: row.calculatedAt?.toISOString() ?? null
  }
}

export const inventoryBalancesService = {
  async list(context: RpcContext, input: StockBalanceListRequest): Promise<StockBalanceListResult> {
    if (!isStockBalanceListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.branchId)
    if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const parent = await tx.warehouse.findFirst({
        where: { tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
          id: input.warehouseId }, select: { id: true }
      })
      if (!parent) throw new RpcFault('INVALID_REQUEST')
      const where = {
        tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        warehouseId: input.warehouseId,
        ...(input.productId ? { productId: input.productId } : { NOT: {
          product: { status: 'ARCHIVED' as const, stockMovements: { some: { movementType: 'REVERSAL' as const, reasonCode: 'OPENING_CORRECTION' } } },
          status: 'CURRENT' as const, onHandQuantityScaled: 0n, availableQuantityScaled: 0n, reservedQuantityScaled: 0n,
          quarantinedQuantityScaled: 0n, damagedQuantityScaled: 0n
        } }),
        ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),
        ...(input.storageLocationId ? { storageLocationId: input.storageLocationId } : {}),
        ...(input.storageBinId ? { storageBinId: input.storageBinId } : {}),
        ...(input.status ? { status: input.status } : {})
      }
      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockBalance.findMany({ where, select: balanceSelect,
          orderBy: [{ productId: 'asc' }, { productVariantId: 'asc' }, { id: 'asc' }],
          skip, take }),
        () => tx.stockBalance.count({ where })
      )
      return { items: rows.map(toBalanceRecord), page: input.page,
        pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) }
    })
  },

  async get(context: RpcContext, input: StockBalanceIdRequest): Promise<StockBalanceRecord | null> {
    if (!isStockBalanceIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    const db = await connectDatabase()
    const row = await db.stockBalance.findFirst({
      where: { tenantId, id: input.balanceId }, select: balanceSelect
    })
    if (!row) return null
    try {
      const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
        row.legalEntityId, row.branchId)
      if (actor.tenantId !== tenantId) return null
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return null
      throw error
    }
    return toBalanceRecord(row)
  }
}
