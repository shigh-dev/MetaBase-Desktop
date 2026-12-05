// src/main/modules/inventory/inventory.counts.snapshot.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import { rescaleStockQuantity } from './inventory.balances.projection'

import { assertOpeningCountFresh } from './inventory.opening.service'

import {
  isCountProductSelection,
  readCountSelection
} from '../../../shared/contracts/inventory-count-workflow'

export const MAX_INVENTORY_COUNT_LINES = 200
export const MAX_INVENTORY_COUNT_LEDGER_EVENTS = 10_000

interface SnapshotDimension {
  readonly id: string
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
  readonly balanceKey: string
  readonly status: string
  readonly quantityScale: number
  readonly onHandQuantityScaled: bigint
  readonly sourceMovementCount: bigint
  readonly sourceLedgerHash: string | null
}

type PhysicalDimension = Pick<
  SnapshotDimension,
  'storageLocationId' | 'storageBinId' | 'productId' | 'productVariantId' | 'unitId' | 'lotId'
>

const dimensionKey = (value: PhysicalDimension): string =>
  JSON.stringify([
    value.storageLocationId,
    value.storageBinId,
    value.productId,
    value.productVariantId,
    value.unitId,
    value.lotId
  ])

const ordered = (rows: readonly SnapshotDimension[]): SnapshotDimension[] =>
  [...rows].sort((a, b) => a.balanceKey.localeCompare(b.balanceKey))

export function inventoryCountSnapshotHash(rows: readonly SnapshotDimension[]): string {
  const payload = ordered(rows).map((r) => [
    r.id,
    r.balanceKey,
    r.onHandQuantityScaled.toString(),
    r.quantityScale,
    r.sourceMovementCount.toString()
  ])

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

export async function loadFrozenInventoryCountSnapshot(
  tx: Prisma.TransactionClient,
  scope: {
    tenantId: string
    legalEntityId: string
    branchId: string
    warehouseId: string
    storageLocationId: string | null
  },
  productIds?: readonly string[]
): Promise<{
  rows: readonly SnapshotDimension[]
  watermark: string
  hash: string
}> {
  if (productIds !== undefined && !isCountProductSelection(productIds)) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const selected = productIds ? [...productIds].sort() : null

  const warehouseWhere = {
    tenantId: scope.tenantId,
    legalEntityId: scope.legalEntityId,
    branchId: scope.branchId,
    warehouseId: scope.warehouseId,

    ...(selected
      ? {
          productId: {
            in: selected
          }
        }
      : {})
  }

  const movementWhere = {
    ...warehouseWhere,

    ...(selected && scope.storageLocationId
      ? {
          storageLocationId: scope.storageLocationId
        }
      : {})
  }

  const rows = await tx.stockBalance.findMany({
    where: {
      ...warehouseWhere,

      ...(scope.storageLocationId
        ? {
            storageLocationId: scope.storageLocationId
          }
        : {})
    },

    select: {
      id: true, tenantId: true, legalEntityId: true, branchId: true, warehouseId: true,
      storageLocationId: true, storageBinId: true, productId: true, productVariantId: true,
      unitId: true, lotId: true, balanceKey: true, status: true, quantityScale: true,
      onHandQuantityScaled: true, sourceMovementCount: true, sourceLedgerHash: true
    },
    take: MAX_INVENTORY_COUNT_LINES + 1
  })

  if (
    rows.length === 0 ||
    (selected !== null && selected.some((id) => !rows.some((row) => row.productId === id))) ||
    rows.length > MAX_INVENTORY_COUNT_LINES ||
    rows.some(
      (r) => r.status !== 'CURRENT' || r.sourceLedgerHash !== null || r.onHandQuantityScaled < 0n
    )
  ) {
    throw new RpcFault('CONFLICT')
  }

  const movements = await tx.stockMovement.findMany({
    where: movementWhere,

    select: {
      id: true,
      eventId: true,
      sourceEventId: true,
      sourceLineKey: true,
      movementIndex: true,
      storageLocationId: true,
      storageBinId: true,
      productId: true,
      productVariantId: true,
      lotId: true,
      unitId: true,
      quantityDeltaScaled: true,
      quantityScale: true,
      postedAt: true
    },

    take: MAX_INVENTORY_COUNT_LEDGER_EVENTS + 1
  })

  if (movements.length > MAX_INVENTORY_COUNT_LEDGER_EVENTS) {
    throw new RpcFault('CONFLICT')
  }

  const count = movements.length

  const byDimension = new Map<string, typeof movements>()

  for (const movement of movements) {
    const key = dimensionKey(movement)
    const existing = byDimension.get(key)

    if (existing) {
      existing.push(movement)
    } else {
      byDimension.set(key, [movement])
    }
  }

  for (const balance of rows) {
    const entries = byDimension.get(dimensionKey(balance)) ?? []

    if (BigInt(entries.length) !== balance.sourceMovementCount) {
      throw new RpcFault('CONFLICT')
    }

    let sum = 0n

    for (const movement of entries) {
      sum += rescaleStockQuantity(
        movement.quantityDeltaScaled,
        movement.quantityScale,
        balance.quantityScale
      )
    }

    if (sum !== balance.onHandQuantityScaled) {
      throw new RpcFault('CONFLICT')
    }

    byDimension.delete(dimensionKey(balance))
  }

  if ((selected !== null || scope.storageLocationId === null) && byDimension.size > 0) {
    throw new RpcFault('CONFLICT')
  }

  const eventDigest = createHash('sha256')
    .update(
      JSON.stringify(
        movements
          .map((m) => [
            m.id,
            m.eventId,
            m.sourceEventId,
            m.sourceLineKey,
            m.movementIndex,
            m.quantityDeltaScaled.toString(),
            m.quantityScale,
            dimensionKey(m),
            m.postedAt.toISOString()
          ])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
      )
    )
    .digest('hex')

  const balanceHash = inventoryCountSnapshotHash(rows)

  return {
    rows: ordered(rows),

    watermark: selected
      ? `selected:v2:${selected.join(',')}:${count}:${balanceHash}`
      : `v1:${count}:${balanceHash}`,

    hash: eventDigest
  }
}

export async function assertInventoryCountSnapshotFresh(
  tx: Prisma.TransactionClient,
  count: {
    id: string
    type: string
    tenantId: string
    legalEntityId: string
    branchId: string
    warehouseId: string
    storageLocationId: string | null
    sourceMovementWatermark: string | null
    sourceLedgerHash: string | null
    expectedLineCount: number
  }
): Promise<void> {
  if (count.type === 'OPENING') {
    return assertOpeningCountFresh(tx, count)
  }

  const watermark = count.sourceMovementWatermark

  const selected = watermark?.startsWith('selected:v2:') ? readCountSelection(watermark) : null

  if (
    !watermark ||
    (!selected && !/^v1:[0-9]+:[0-9a-f]{64}$/.test(watermark)) ||
    !count.sourceLedgerHash
  ) {
    throw new RpcFault('CONFLICT')
  }

  const current = await loadFrozenInventoryCountSnapshot(tx, count, selected ?? undefined)

  if (
    current.watermark !== count.sourceMovementWatermark ||
    current.hash !== count.sourceLedgerHash ||
    current.rows.length !== count.expectedLineCount
  ) {
    throw new RpcFault('CONFLICT')
  }

  if (selected) {
    const lines = await tx.stockCountLine.findMany({
      where: {
        tenantId: count.tenantId,
        legalEntityId: count.legalEntityId,
        branchId: count.branchId,
        warehouseId: count.warehouseId,
        stockCountId: count.id
      },

      select: {
        lineKey: true, storageLocationId: true, storageBinId: true, productId: true,
        productVariantId: true, unitId: true, lotId: true, serialNumberId: true,
        quantityScale: true, baseQuantityScale: true, expectedQuantityScaled: true,
        expectedBaseQuantityScaled: true
      },
      take: MAX_INVENTORY_COUNT_LINES + 1
    })

    if (lines.length !== current.rows.length) {
      throw new RpcFault('CONFLICT')
    }

    const keys = new Set<string>()
    const balancesByLineKey = new Map<string, SnapshotDimension>(current.rows.map(balance => [
      `BAL-${createHash('sha256').update(balance.balanceKey).digest('hex')}`, balance
    ] as const))

    for (const line of lines) {
      const row = balancesByLineKey.get(line.lineKey)

      if (
        !row ||
        keys.has(line.lineKey) ||
        dimensionKey(line) !== dimensionKey(row) ||
        line.serialNumberId !== null ||
        line.quantityScale !== row.quantityScale ||
        line.baseQuantityScale !== row.quantityScale ||
        line.expectedQuantityScaled !== row.onHandQuantityScaled ||
        line.expectedBaseQuantityScaled !== row.onHandQuantityScaled
      ) {
        throw new RpcFault('CONFLICT')
      }

      keys.add(line.lineKey)
    }
  }
}
