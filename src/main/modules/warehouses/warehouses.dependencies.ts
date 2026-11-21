import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient

type WarehouseIdentity = {
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly id: string
}

const referenceRelations = {
  storageLocations: true,
  stockMovements: true,
  stockBalances: true,
  stockReservations: true,
  stockAdjustments: true,
  stockCounts: true,
  stockLots: true,
  serialNumbers: true,
  stockAllocations: true,
  outgoingStockTransfers: true,
  incomingStockTransfers: true,
  stockTransferShipments: true,
  stockTransferReceipts: true,
  receivingPurchaseOrders: true,
  goodsReceipts: true,
  purchaseInvoiceLines: true,
  purchaseReturnLines: true,
  fulfillmentSalesOrders: true,
  deliveryNotes: true,
  salesInvoiceLines: true,
  salesReturnLines: true,
  posTerminals: true
} as const satisfies Prisma.WarehouseCountOutputTypeSelect

export async function assertWarehouseMayClose(
  tx: Tx,
  warehouse: WarehouseIdentity
): Promise<void> {
  const where = {
    tenantId: warehouse.tenantId,
    legalEntityId: warehouse.legalEntityId,
    branchId: warehouse.branchId,
    warehouseId: warehouse.id
  }

  const [unarchivedLocations, occupiedBalances, activeReservations, pendingAdjustments,
    openCounts, transferLinks, allocatedStock, pointOfSaleLinks] = await Promise.all([
    tx.storageLocation.count({ where: { ...where, status: { not: 'ARCHIVED' } } }),
    tx.stockBalance.count({ where: {
      ...where,
      OR: [
        { onHandQuantityScaled: { not: 0n } },
        { reservedQuantityScaled: { not: 0n } },
        { quarantinedQuantityScaled: { not: 0n } },
        { damagedQuantityScaled: { not: 0n } }
      ]
    } }),
    tx.stockReservation.count({ where: {
      ...where, status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] }
    } }),
    tx.stockAdjustment.count({ where: {
      ...where, status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'] }
    } }),
    tx.stockCount.count({ where: {
      ...where, status: { in: ['DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED'] }
    } }),
    tx.warehouse.count({ where: {
      tenantId: warehouse.tenantId, id: warehouse.id,
      OR: [
        { outgoingStockTransfers: { some: {} } },
        { incomingStockTransfers: { some: {} } },
        { stockTransferShipments: { some: {} } },
        { stockTransferReceipts: { some: {} } }
      ]
    } }),
    tx.stockAllocation.count({ where }),
    tx.warehouse.findFirst({
      where: { tenantId: warehouse.tenantId, id: warehouse.id },
      select: { _count: { select: { posTerminals: true } } }
    })
  ])

  if (unarchivedLocations || occupiedBalances || activeReservations || pendingAdjustments ||
      openCounts || transferLinks || allocatedStock || (pointOfSaleLinks?._count.posTerminals ?? 0)) {
    throw new RpcFault('CONFLICT')
  }
}

export async function assertWarehouseMayArchive(
  tx: Tx,
  warehouse: WarehouseIdentity
): Promise<void> {
  const row = await tx.warehouse.findFirst({
    where: {
      tenantId: warehouse.tenantId,
      legalEntityId: warehouse.legalEntityId,
      branchId: warehouse.branchId,
      id: warehouse.id
    },
    select: { _count: { select: referenceRelations } }
  })
  if (!row) throw new RpcFault('INVALID_REQUEST')
  if (Object.values(row._count as Record<string, number>).some((count) => count > 0)) {
    throw new RpcFault('CONFLICT')
  }
}
