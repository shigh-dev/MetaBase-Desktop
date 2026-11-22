// src\main\modules\sales\sales.orders.reservations.balances.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { calculateInventoryReserved, rescaleStockQuantity } from
  '../inventory/inventory.balances.projection'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesReservationBlocker } from
  '../../../shared/contracts/sales/sales-orders/sales-order-reservations'

type Tx = Prisma.TransactionClient

export async function inspectSalesLineStock(
  tx: Tx, scope: { tenantId: string; legalEntityId: string; branchId: string;
    warehouseId: string; productId: string; productVariantId: string; unitId: string },
  quantityScale: number, stillNeeded: bigint
): Promise<{ available: bigint | null; blockers: readonly SalesReservationBlocker[] }> {
  const blockers: SalesReservationBlocker[] = []
  const identity = { ...scope, storageLocationId: null, storageBinId: null,
    lotId: null, serialNumberId: null }
  const balanceKey = deriveStockBalanceKey(identity)
  const balance = await tx.stockBalance.findUnique({ where: {
    tenantId_legalEntityId_branchId_warehouseId_balanceKey: {
      tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, warehouseId: scope.warehouseId, balanceKey
    }
  } })
  if (!balance || balance.status !== 'CURRENT') {
    return { available: null, blockers: ['BALANCE_MISSING_OR_STALE'] }
  }
  const movementCount = await tx.stockMovement.count({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, warehouseId: scope.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: scope.productId, productVariantId: scope.productVariantId,
    unitId: scope.unitId, lotId: null
  } })
  if (balance.sourceMovementCount !== BigInt(movementCount) ||
    balance.sourceLedgerHash !== null) blockers.push('BALANCE_LEDGER_MISMATCH')
  const held = await calculateInventoryReserved(tx, identity, balance.quantityScale)
  if (held !== balance.reservedQuantityScaled ||
    balance.availableQuantityScaled !== balance.onHandQuantityScaled -
      balance.reservedQuantityScaled - balance.quarantinedQuantityScaled -
      balance.damagedQuantityScaled) blockers.push('BALANCE_RESERVATION_MISMATCH')
  let available: bigint | null = null
  try {
    available = rescaleStockQuantity(balance.availableQuantityScaled,
      balance.quantityScale, quantityScale)
  } catch (error: unknown) {
    if (!(error instanceof RpcFault)) throw error
    blockers.push('BALANCE_LEDGER_MISMATCH')
  }
  if (available !== null && (available < 0n || stillNeeded > available)) {
    blockers.push('INSUFFICIENT_AVAILABLE_STOCK')
  }
  return { available, blockers }
}
