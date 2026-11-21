import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient

type BinIdentity = {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId: string
}

const incomingRelations = {
  stockMovements: true,
  stockBalances: true,
  stockReservations: true,
  stockAdjustments: true,
  stockCountLines: true,
  goodsReceiptLines: true,
  serialNumbers: true,
  stockAllocations: true
} as const satisfies Prisma.StorageBinCountOutputTypeSelect

function scopedBin(value: BinIdentity) {
  return {
    tenantId: value.tenantId, legalEntityId: value.legalEntityId,
    branchId: value.branchId, warehouseId: value.warehouseId,
    storageLocationId: value.storageLocationId, storageBinId: value.id
  }
}

export async function assertStorageBinMayBecomeInactive(
  tx: Tx, bin: BinIdentity
): Promise<void> {
  const where = scopedBin(bin)
  const [occupied, reservations, adjustments, counts, allocations] = await Promise.all([
    tx.stockBalance.count({ where: {
      ...where, OR: [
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
    tx.stockCountLine.count({ where: {
      ...where, stockCount: { status: { in: [
        'DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED'
      ] } }
    } }),
    tx.stockAllocation.count({ where })
  ])
  if (occupied || reservations || adjustments || counts || allocations) {
    throw new RpcFault('CONFLICT')
  }
}

export async function assertStorageBinMayArchive(
  tx: Tx, bin: BinIdentity
): Promise<void> {
  const row = await tx.storageBin.findFirst({
    where: {
      tenantId: bin.tenantId, legalEntityId: bin.legalEntityId,
      branchId: bin.branchId, warehouseId: bin.warehouseId,
      storageLocationId: bin.storageLocationId, id: bin.id
    },
    select: { _count: { select: incomingRelations } }
  })
  if (!row) throw new RpcFault('INVALID_REQUEST')
  if (Object.values(row._count as Record<string, number>).some((count) => count > 0)) {
    throw new RpcFault('CONFLICT')
  }
}
