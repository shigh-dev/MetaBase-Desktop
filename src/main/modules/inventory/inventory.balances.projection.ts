// src/main/modules/inventory/inventory.balances.projection.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import {
  INVENTORY_INT64_MAX,
  INVENTORY_INT64_MIN
} from '../../../shared/contracts/inventory-validation'

import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'

import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

type Tx = Prisma.TransactionClient

const ACTIVE_RESERVATIONS = ['ACTIVE', 'PARTIALLY_FULFILLED'] as const

const ACTIVE_ALLOCATIONS = ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] as const

export type BalanceDimension = Pick<
  StockMovementDraft,
  | 'tenantId'
  | 'legalEntityId'
  | 'branchId'
  | 'warehouseId'
  | 'storageLocationId'
  | 'storageBinId'
  | 'productId'
  | 'productVariantId'
  | 'unitId'
  | 'lotId'
>

export function balanceIdentityWhere(input: BalanceDimension) {
  return {
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    branchId: input.branchId,
    warehouseId: input.warehouseId,

    storageLocationId: input.storageLocationId ?? null,

    storageBinId: input.storageBinId ?? null,

    productId: input.productId,
    productVariantId: input.productVariantId,
    unitId: input.unitId,

    lotId: input.lotId ?? null
  }
}

export function assertInventoryInt64(value: bigint): bigint {
  if (value < INVENTORY_INT64_MIN || value > INVENTORY_INT64_MAX) {
    throw new RpcFault('CONFLICT')
  }

  return value
}

export function rescaleStockQuantity(value: bigint, from: number, to: number): bigint {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from > 18 ||
    to > 18
  ) {
    throw new RpcFault('INVALID_REQUEST')
  }

  if (from === to) {
    return assertInventoryInt64(value)
  }

  if (to > from) {
    return assertInventoryInt64(value * 10n ** BigInt(to - from))
  }

  const divisor = 10n ** BigInt(from - to)

  if (value % divisor !== 0n) {
    throw new RpcFault('CONFLICT')
  }

  return assertInventoryInt64(value / divisor)
}

export async function calculateInventoryReserved(
  tx: Tx,
  dimension: BalanceDimension,
  quantityScale: number
): Promise<bigint> {
  const where = balanceIdentityWhere(dimension)

  const [reservations, allocations] = await Promise.all([
    tx.stockReservation.findMany({
      where: {
        ...where,
        status: {
          in: [...ACTIVE_RESERVATIONS]
        }
      },
      select: {
        reservedQuantityScaled: true,
        fulfilledQuantityScaled: true,
        releasedQuantityScaled: true,
        quantityScale: true
      },
      take: 1001
    }),

    tx.stockAllocation.findMany({
      where: {
        ...where,
        status: {
          in: [...ACTIVE_ALLOCATIONS]
        }
      },
      select: {
        quantityScaled: true,
        fulfilledQuantityScaled: true,
        releasedQuantityScaled: true,
        quantityScale: true
      },
      take: 1001
    })
  ])

  if (reservations.length > 1000 || allocations.length > 1000) {
    throw new RpcFault('CONFLICT')
  }

  let reserved = 0n

  for (const entry of [
    ...reservations.map((row) => ({
      quantity: row.reservedQuantityScaled,
      fulfilled: row.fulfilledQuantityScaled,
      released: row.releasedQuantityScaled,
      scale: row.quantityScale
    })),

    ...allocations.map((row) => ({
      quantity: row.quantityScaled,
      fulfilled: row.fulfilledQuantityScaled,
      released: row.releasedQuantityScaled,
      scale: row.quantityScale
    }))
  ]) {
    const remaining = entry.quantity - entry.fulfilled - entry.released

    if (remaining < 0n) {
      throw new RpcFault('CONFLICT')
    }

    reserved = assertInventoryInt64(
      reserved + rescaleStockQuantity(remaining, entry.scale, quantityScale)
    )
  }

  return reserved
}

export async function classifyInventoryHold(
  tx: Tx,
  input: BalanceDimension,
  onHand: bigint
): Promise<{
  quarantined: bigint
  damaged: bigint
}> {
  const where = {
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    branchId: input.branchId,
    warehouseId: input.warehouseId
  }

  const [wh, location, bin, lot] = await Promise.all([
    tx.warehouse.findFirst({
      where: {
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId,
        branchId: input.branchId,
        id: input.warehouseId,
        archivedAt: null
      },
      select: {
        isQuarantineWarehouse: true
      }
    }),

    input.storageLocationId
      ? tx.storageLocation.findFirst({
          where: {
            ...where,
            id: input.storageLocationId
          },
          select: {
            isQuarantineLocation: true,
            type: true
          }
        })
      : Promise.resolve(null),

    input.storageBinId
      ? tx.storageBin.findFirst({
          where: {
            ...where,
            id: input.storageBinId,

            storageLocationId: input.storageLocationId ?? undefined
          },
          select: {
            isQuarantineBin: true,
            type: true,
            status: true
          }
        })
      : Promise.resolve(null),

    input.lotId
      ? tx.stockLot.findFirst({
          where: {
            tenantId: input.tenantId,
            productId: input.productId,
            productVariantId: input.productVariantId,
            id: input.lotId
          },
          select: {
            status: true,
            qualityStatus: true,
            isRecallAffected: true,
            expiresOn: true
          }
        })
      : Promise.resolve(null)
  ])

  if (
    !wh ||
    (input.storageLocationId && !location) ||
    (input.storageBinId && !bin) ||
    (input.lotId && !lot)
  ) {
    throw new RpcFault('CONFLICT')
  }

  const quarantined =
    wh.isQuarantineWarehouse ||
    location?.isQuarantineLocation ||
    bin?.isQuarantineBin ||
    bin?.status === 'QUARANTINE' ||
    (lot !== null &&
      (lot.status !== 'ACTIVE' ||
        lot.qualityStatus !== 'RELEASED' ||
        lot.isRecallAffected ||
        (lot.expiresOn !== null && lot.expiresOn <= new Date())))

  const damaged = !quarantined && (location?.type === 'DAMAGED' || bin?.type === 'DAMAGED')

  return {
    quarantined: quarantined ? onHand : 0n,

    damaged: damaged ? onHand : 0n
  }
}

export async function applyInventoryMovementProjection(
  tx: Tx,
  draft: StockMovementDraft,

  inserted: {
    id: string
    eventId: string
    postedAt: Date
  }
): Promise<void> {
  const identity = balanceIdentityWhere(draft)

  const balanceKey = deriveStockBalanceKey(draft)

  const scopedKey = {
    tenantId: draft.tenantId,
    legalEntityId: draft.legalEntityId,
    branchId: draft.branchId,
    warehouseId: draft.warehouseId,
    balanceKey
  }

  const before = await tx.stockBalance.findUnique({
    where: {
      tenantId_legalEntityId_branchId_warehouseId_balanceKey: scopedKey
    }
  })

  const movementCount = await tx.stockMovement.count({
    where: identity
  })

  if (
    movementCount < 1 ||
    movementCount > 2_147_483_647 ||
    (before
      ? before.status !== 'CURRENT' || before.sourceMovementCount !== BigInt(movementCount - 1)
      : movementCount !== 1)
  ) {
    throw new RpcFault('CONFLICT')
  }

  if (before?.sourceLedgerHash) {
    throw new RpcFault('CONFLICT')
  }

  const scale = before?.quantityScale ?? draft.quantityScale

  const delta = rescaleStockQuantity(BigInt(draft.quantityDeltaScaled), draft.quantityScale, scale)

  const onHand = assertInventoryInt64((before?.onHandQuantityScaled ?? 0n) + delta)

  if (onHand < 0n) {
    throw new RpcFault('CONFLICT')
  }

  const reserved = await calculateInventoryReserved(tx, draft, scale)

  const { quarantined, damaged } = await classifyInventoryHold(tx, draft, onHand)

  const available = assertInventoryInt64(onHand - reserved - quarantined - damaged)

  if (available < 0n) {
    throw new RpcFault('CONFLICT')
  }

  const now = new Date()

  const data = {
    status: 'CURRENT' as const,
    quantityScale: scale,

    onHandQuantityScaled: onHand,
    reservedQuantityScaled: reserved,
    availableQuantityScaled: available,
    quarantinedQuantityScaled: quarantined,
    damagedQuantityScaled: damaged,

    lastMovementId: inserted.id,
    lastMovementEventId: inserted.eventId,
    lastMovementPostedAt: inserted.postedAt,

    sourceEventWatermark: draft.sourceEventId,

    sourceMovementCount: BigInt(movementCount),

    sourceLedgerHash: null,

    calculatedAt: now,
    lastValidatedAt: now,
    failureReasonCode: null
  }

  if (before) {
    const result = await tx.stockBalance.updateMany({
      where: {
        ...scopedKey,

        projectionVersion: before.projectionVersion,

        sourceMovementCount: before.sourceMovementCount,

        status: 'CURRENT'
      },
      data: {
        ...data,

        projectionVersion: {
          increment: 1
        }
      }
    })

    if (result.count !== 1) {
      throw new RpcFault('CONFLICT')
    }
  } else {
    await tx.stockBalance.create({
      data: {
        ...identity,
        balanceKey,
        ...data,
        projectionVersion: 1,
        calculationVersion: 1
      }
    })
  }
}

export async function refreshInventoryProjectedHolds(
  tx: Tx,
  identity: BalanceDimension
): Promise<void> {
  const balanceKey = deriveStockBalanceKey(identity)

  const scopedKey = {
    tenantId: identity.tenantId,
    legalEntityId: identity.legalEntityId,
    branchId: identity.branchId,
    warehouseId: identity.warehouseId,
    balanceKey
  }

  const current = await tx.stockBalance.findUnique({
    where: {
      tenantId_legalEntityId_branchId_warehouseId_balanceKey: scopedKey
    }
  })

  if (!current || current.status !== 'CURRENT') {
    throw new RpcFault('CONFLICT')
  }

  const count = await tx.stockMovement.count({
    where: balanceIdentityWhere(identity)
  })

  if (current.sourceMovementCount !== BigInt(count)) {
    throw new RpcFault('CONFLICT')
  }

  const reserved = await calculateInventoryReserved(tx, identity, current.quantityScale)

  const { quarantined, damaged } = await classifyInventoryHold(
    tx,
    identity,
    current.onHandQuantityScaled
  )

  const available = assertInventoryInt64(
    current.onHandQuantityScaled - reserved - quarantined - damaged
  )

  if (available < 0n) {
    throw new RpcFault('CONFLICT')
  }

  const result = await tx.stockBalance.updateMany({
    where: {
      ...scopedKey,

      projectionVersion: current.projectionVersion,

      sourceMovementCount: current.sourceMovementCount,

      status: 'CURRENT'
    },
    data: {
      reservedQuantityScaled: reserved,
      availableQuantityScaled: available,
      quarantinedQuantityScaled: quarantined,
      damagedQuantityScaled: damaged,

      projectionVersion: {
        increment: 1
      },

      calculatedAt: new Date()
    }
  })

  if (result.count !== 1) {
    throw new RpcFault('CONFLICT')
  }
}
