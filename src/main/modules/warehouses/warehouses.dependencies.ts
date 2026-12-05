// src/main/modules/warehouses/warehouses.dependencies.ts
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

export async function warehouseHasDependencies(
  tx: Tx,
  warehouse: WarehouseIdentity
): Promise<boolean> {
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
  return Object.values(row._count).some((count) => count > 0)
}
