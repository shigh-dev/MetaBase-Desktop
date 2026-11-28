// src/main/modules/inventory/inventory.adjustments.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

interface CountLineDimension {
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly lotId: string | null
  readonly serialNumberId: string | null
  readonly quantityScale: number
  readonly baseQuantityScale: number
}

export async function assertCountVariancePostingEligibility(
  tx: Prisma.TransactionClient,
  line: CountLineDimension,
  delta: bigint
): Promise<void> {
  if (
    delta === 0n ||
    line.serialNumberId ||
    line.quantityScale !== line.baseQuantityScale ||
    (line.storageBinId !== null && line.storageLocationId === null)
  ) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const scope = {
    tenantId: line.tenantId,
    legalEntityId: line.legalEntityId,
    branchId: line.branchId,
    warehouseId: line.warehouseId
  }

  const [tenant, entity, branch, warehouse, location, bin, product, variant, unit, lot] =
    await Promise.all([
      tx.tenant.findFirst({
        where: {
          id: line.tenantId,
          status: 'ACTIVE',
          archivedAt: null
        },
        select: { id: true }
      }),

      tx.legalEntity.findFirst({
        where: {
          tenantId: line.tenantId,
          id: line.legalEntityId,
          status: 'ACTIVE',
          archivedAt: null
        },
        select: { id: true }
      }),

      tx.branch.findFirst({
        where: {
          tenantId: line.tenantId,
          legalEntityId: line.legalEntityId,
          id: line.branchId,
          status: 'ACTIVE',
          archivedAt: null
        },
        select: { id: true }
      }),

      tx.warehouse.findFirst({
        where: {
          tenantId: line.tenantId,
          legalEntityId: line.legalEntityId,
          branchId: line.branchId,
          id: line.warehouseId,
          archivedAt: null
        },
        select: {
          status: true,
          allowShipping: true,
          allowReceiving: true,
          isQuarantineWarehouse: true,
          requireLocationTracking: true,
          requireBinTracking: true
        }
      }),

      line.storageLocationId
        ? tx.storageLocation.findFirst({
            where: {
              ...scope,
              id: line.storageLocationId
            },
            select: {
              status: true,
              allowShipping: true,
              allowReceiving: true,
              allowPicking: true,
              allowPutaway: true,
              isQuarantineLocation: true
            }
          })
        : Promise.resolve(null),

      line.storageBinId
        ? tx.storageBin.findFirst({
            where: {
              ...scope,
              id: line.storageBinId,
              storageLocationId: line.storageLocationId ?? undefined
            },
            select: {
              status: true,
              allowPicking: true,
              allowPutaway: true,
              isQuarantineBin: true
            }
          })
        : Promise.resolve(null),

      tx.product.findFirst({
        where: {
          tenantId: line.tenantId,
          id: line.productId
        },
        select: {
          id: true,
          status: true,
          kind: true,
          trackInventory: true,
          trackLots: true,
          trackSerialNumbers: true,
          baseUnitId: true
        }
      }),

      tx.productVariant.findFirst({
        where: {
          tenantId: line.tenantId,
          productId: line.productId,
          id: line.productVariantId
        },
        select: {
          status: true
        }
      }),

      tx.unit.findFirst({
        where: {
          id: line.unitId
        },
        select: {
          status: true,
          tenantId: true,
          ownerKey: true
        }
      }),

      line.lotId
        ? tx.stockLot.findFirst({
            where: {
              tenantId: line.tenantId,
              productId: line.productId,
              productVariantId: line.productVariantId,
              id: line.lotId
            },
            select: {
              status: true,
              qualityStatus: true,
              isRecallAffected: true,
              expiresOn: true,
              warehouseId: true
            }
          })
        : Promise.resolve(null)
    ])

  if (
    !tenant ||
    !entity ||
    !branch ||
    !warehouse ||
    !product ||
    !variant ||
    !unit ||
    (line.storageLocationId && !location) ||
    (line.storageBinId && !bin) ||
    (line.lotId && !lot)
  ) {
    throw new RpcFault('INVALID_REQUEST')
  }

  if (
    warehouse.status !== 'ACTIVE' ||
    warehouse.isQuarantineWarehouse ||
    (warehouse.requireLocationTracking && !line.storageLocationId) ||
    (warehouse.requireBinTracking && !line.storageBinId) ||
    !((delta > 0n && warehouse.allowReceiving) || (delta < 0n && warehouse.allowShipping)) ||
    (location?.status !== undefined &&
      (location.status !== 'ACTIVE' ||
        location.isQuarantineLocation ||
        !(
          (delta > 0n && location.allowReceiving && location.allowPutaway) ||
          (delta < 0n && location.allowShipping && location.allowPicking)
        ))) ||
    (bin?.status !== undefined &&
      (bin.status !== 'ACTIVE' ||
        bin.isQuarantineBin ||
        !(delta > 0n ? bin.allowPutaway : bin.allowPicking))) ||
    product.kind !== 'STOCK_ITEM' ||
    product.status !== 'ACTIVE' ||
    !product.trackInventory ||
    product.trackSerialNumbers ||
    product.baseUnitId !== line.unitId ||
    variant.status !== 'ACTIVE' ||
    unit.status !== 'ACTIVE' ||
    (unit.tenantId !== null && unit.tenantId !== line.tenantId) ||
    (product.trackLots && !line.lotId) ||
    (lot !== null &&
      (lot.status !== 'ACTIVE' ||
        lot.qualityStatus !== 'RELEASED' ||
        lot.isRecallAffected ||
        (lot.expiresOn !== null && lot.expiresOn <= new Date()) ||
        (lot.warehouseId !== null && lot.warehouseId !== line.warehouseId)))
  ) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const productUnits = await tx.productUnit.findMany({
    where: {
      tenantId: line.tenantId,
      productId: line.productId,
      unitId: line.unitId,
      unitOwnerKey: unit.ownerKey,
      status: 'ACTIVE',
      archivedAt: null,
      isStockUnit: true,
      OR: [{ productVariantId: line.productVariantId }, { productVariantId: null }]
    },
    select: {
      productVariantId: true,
      quantityScale: true
    },
    take: 3
  })

  const exact = productUnits.filter((row) => row.productVariantId === line.productVariantId)

  const candidates = exact.length
    ? exact
    : productUnits.filter((row) => row.productVariantId === null)

  if (candidates.length !== 1 || candidates[0].quantityScale !== line.quantityScale) {
    throw new RpcFault('INVALID_REQUEST')
  }
}
