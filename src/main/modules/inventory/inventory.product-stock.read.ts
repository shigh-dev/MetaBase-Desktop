// src/main/modules/inventory/inventory.product-stock.read.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { OVERVIEW_MAX_BALANCES, summarizeInventoryProduct } from '../../../shared/contracts/inventory-overview'
import type { BalancePart, InventoryQuantitySummary } from '../../../shared/contracts/inventory-overview'

type Scope = { tenantId: string; legalEntityId: string; branchId: string; warehouseId?: string }
type Product = { id: string; baseUnitId: string | null }
export interface ProductStockRead {
  readonly balanceCount: number
  readonly movementCount: number
  readonly summary: InventoryQuantitySummary
}
const balanceSelect = {
  productId: true, unitId: true, status: true, quantityScale: true,
  onHandQuantityScaled: true, reservedQuantityScaled: true, availableQuantityScaled: true,
  quarantinedQuantityScaled: true, damagedQuantityScaled: true, sourceMovementCount: true
} as const

/** Scope must already have been authorized by the calling service. */
export async function readProductStock(
  tx: Prisma.TransactionClient, scope: Scope, products: readonly Product[]
): Promise<Map<string, ProductStockRead>> {
  if (products.length > 200 || new Set(products.map(p => p.id)).size !== products.length) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const result = new Map<string, ProductStockRead>()
  if (!products.length) return result
  const where = { ...scope, productId: { in: products.map(p => p.id) } }
  const [balances, movements] = await Promise.all([
    tx.stockBalance.groupBy({ by: ['productId'], where, _count: { _all: true } }),
    tx.stockMovement.groupBy({ by: ['productId'], where, _count: { _all: true } })
  ])
  const balanceCounts = new Map(balances.map(b => [b.productId, b._count._all]))
  const movementCounts = new Map(movements.map(m => [m.productId, m._count._all]))
  const detailIds = balances.filter(b => b._count._all <= OVERVIEW_MAX_BALANCES).map(b => b.productId)
  const details = detailIds.length ? await tx.stockBalance.findMany({
    where: { ...scope, productId: { in: detailIds } }, select: balanceSelect
  }) : []
  const grouped = new Map<string, BalancePart[]>()
  for (const row of details) {
    const group = grouped.get(row.productId)
    if (group) group.push(row)
    else grouped.set(row.productId, [row])
  }
  for (const product of products) {
    const balanceCount = balanceCounts.get(product.id) ?? 0
    const movementCount = movementCounts.get(product.id) ?? 0
    result.set(product.id, { balanceCount, movementCount,
      summary: summarizeInventoryProduct(product.baseUnitId, balanceCount, movementCount, grouped.get(product.id) ?? []) })
  }
  return result
}
