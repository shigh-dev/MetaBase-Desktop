import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient

type LocationIdentity = {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
}

const incomingRelations = {
  bins: true,
  stockMovements: true,
  stockBalances: true,
  stockReservations: true,
  stockAdjustments: true,
  stockCounts: true,
  stockCountLines: true,
  goodsReceiptLines: true,
  serialNumbers: true,
  stockAllocations: true
} as const satisfies Prisma.StorageLocationCountOutputTypeSelect

function locationWhere(location: LocationIdentity) {
  return {
    tenantId: location.tenantId,
    legalEntityId: location.legalEntityId,
    branchId: location.branchId,
    warehouseId: location.warehouseId,
    storageLocationId: location.id
  }
}

export async function assertStorageLocationMayBecomeInactive(
  tx: Tx,
  location: LocationIdentity
): Promise<void> {
  const where = locationWhere(location)
  const [activeBins, occupiedBalances, liveReservations, pendingAdjustments,
    openCounts, allocations] = await Promise.all([
    tx.storageBin.count({ where: { ...where, status: 'ACTIVE' } }),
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
    tx.stockAllocation.count({ where })
  ])
  if (activeBins || occupiedBalances || liveReservations || pendingAdjustments ||
      openCounts || allocations) {
    throw new RpcFault('CONFLICT')
  }
}

export async function assertStorageLocationMayArchive(
  tx: Tx,
  location: LocationIdentity
): Promise<void> {
  const row = await tx.storageLocation.findFirst({
    where: {
      tenantId: location.tenantId,
      legalEntityId: location.legalEntityId,
      branchId: location.branchId,
      warehouseId: location.warehouseId,
      id: location.id
    },
    select: { _count: { select: incomingRelations } }
  })
  if (!row) throw new RpcFault('INVALID_REQUEST')
  if (Object.values(row._count as Record<string, number>).some((count) => count > 0)) {
    throw new RpcFault('CONFLICT')
  }
}
