// src/main/modules/dashboard/dashboard-inventory.service.ts

import { performance } from 'node:perf_hooks'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMoney } from '../../../shared/contracts/dashboard/dashboard'
import { readVerifiedWeightedAverageStock } from '../inventory/inventory.weighted-average-cost.service'
import { addDashboardAmount, dashboardMoneyFromAmounts } from './dashboard-commerce.service'
import type { DashboardReadScope } from './dashboard-commerce.service'

import { WEIGHTED_AVERAGE_MOVEMENT_TYPES } from '../../../shared/contracts/stock-movements'

const MAX_BALANCES = 128
const MAX_MOVEMENTS = 1000
const SCAN_BUDGET_MS = 1200

export async function readDashboardInventoryValue(
  tx: Prisma.TransactionClient, actor: AuthorizedFeatureActor, scope: DashboardReadScope, now: Date
): Promise<DashboardMoney> {
  if (actor.tenantId !== scope.tenantId) return dashboardDenied()
  if (!Number.isFinite(now.getTime())) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const deadline = performance.now() + SCAN_BUDGET_MS
  const checkBudget = (): void => {
    if (performance.now() >= deadline) throw new RpcFault('UNAVAILABLE')
  }

  try {
    const movementCount = await tx.stockMovement.count({ where: scope, take: MAX_MOVEMENTS + 1 })
    checkBudget()
    if (movementCount > MAX_MOVEMENTS) return dashboardUnavailable('UNSUPPORTED_SCOPE')
    const balances = await tx.stockBalance.findMany({ where: scope, orderBy: { id: 'asc' }, take: MAX_BALANCES + 1,
      select: { warehouseId: true, productId: true, productVariantId: true, unitId: true,
        storageLocationId: true, storageBinId: true, lotId: true, status: true,
        quantityScale: true, onHandQuantityScaled: true, reservedQuantityScaled: true,
        availableQuantityScaled: true, quarantinedQuantityScaled: true, damagedQuantityScaled: true,
        sourceMovementCount: true, lastMovementPostedAt: true } })
    checkBudget()
    if (balances.length > MAX_BALANCES) return dashboardUnavailable('UNSUPPORTED_SCOPE')
    if (movementCount === 0 && balances.length === 0) return dashboardReady([])
    if (movementCount === 0 || balances.length === 0) return dashboardUnavailable('INCOMPLETE_SOURCE')

    const seen = new Set<string>()
    let projectedCount = 0n
    for (const row of balances) {
      const key = JSON.stringify([row.warehouseId, row.productId, row.productVariantId])
      if (seen.has(key) || row.status !== 'CURRENT' || row.sourceMovementCount <= 0n ||
        row.onHandQuantityScaled < 0n || row.reservedQuantityScaled < 0n || row.availableQuantityScaled < 0n ||
        row.availableQuantityScaled + row.reservedQuantityScaled !== row.onHandQuantityScaled ||
        !row.lastMovementPostedAt || row.lastMovementPostedAt.getTime() > now.getTime()) {
        return dashboardUnavailable('INCOMPLETE_SOURCE')
      }
      if (row.storageLocationId !== null || row.storageBinId !== null || row.lotId !== null ||
        row.quarantinedQuantityScaled !== 0n || row.damagedQuantityScaled !== 0n) {
        return dashboardUnavailable('SOURCE_NOT_VERIFIED')
      }
      seen.add(key)
      projectedCount += row.sourceMovementCount
    }
    if (projectedCount !== BigInt(movementCount)) return dashboardUnavailable('INCOMPLETE_SOURCE')

    const unsupported = await tx.stockMovement.findFirst({ select: { id: true }, where: { ...scope, OR: [
      { movementType: { notIn: [...WEIGHTED_AVERAGE_MOVEMENT_TYPES] } },
      { reversesMovementId: { not: null }, movementType: { not: 'REVERSAL' } },
      { reversalMovements: { some: {} }, movementType: { not: 'OPENING' } },
      { postedAt: { gt: now } }, { effectiveAt: { gt: now } }
    ] } })
    checkBudget()
    if (unsupported) return dashboardUnavailable('SOURCE_NOT_VERIFIED')

    const amounts = new Map<string, bigint>()
    const effectiveAt = now.toISOString()
    for (const row of balances) {
      checkBudget()
      const basis = await readVerifiedWeightedAverageStock(tx, actor, {
        ...scope, warehouseId: row.warehouseId, productId: row.productId, productVariantId: row.productVariantId,
        unitId: row.unitId, storageLocationId: null, storageBinId: null, lotId: null,
        conversionNumerator: '1', conversionDenominator: '1', effectiveAt
      }, checkBudget)
      if (BigInt(basis.movementCount) !== row.sourceMovementCount || basis.quantityScale !== row.quantityScale ||
        basis.quantityScaled !== row.onHandQuantityScaled || basis.availableQuantityScaled !== row.availableQuantityScaled ||
        basis.lastMovementPostedAt.getTime() !== row.lastMovementPostedAt?.getTime() || basis.valueMinor < 0n ||
        (basis.quantityScaled === 0n && basis.valueMinor !== 0n)) return dashboardUnavailable('INCOMPLETE_SOURCE')
      addDashboardAmount(amounts, basis.currencyCode, basis.valueMinor)
    }
    checkBudget()
    const result = await dashboardMoneyFromAmounts(tx, amounts)
    checkBudget()
    return result
  } catch (error) {
    if (error instanceof RpcFault) {
      if (error.code === 'ACCESS_DENIED') return dashboardDenied()
      if (error.code === 'UNAVAILABLE') return dashboardUnavailable('UNSUPPORTED_SCOPE')
      if (error.code === 'CONFLICT' || error.code === 'INVALID_REQUEST') return dashboardUnavailable('SOURCE_NOT_VERIFIED')
    }
    throw error
  }
}
