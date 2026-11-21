import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { balanceIdentityWhere, rescaleStockQuantity, assertInventoryInt64 } from './inventory.balances.projection'
import type { BalanceDimension } from './inventory.balances.projection'

export interface InventoryBalanceLedgerCheck {
  readonly complete: boolean
  readonly matches: boolean
  readonly ledgerMovementCount: number
  readonly projectedMovementCount: string | null
  readonly ledgerQuantityScaled: string | null
  readonly projectedQuantityScaled: string | null
  readonly scale: number | null
}

export async function verifyInventoryBalanceLedger(
  tx: Prisma.TransactionClient, identity: BalanceDimension
): Promise<InventoryBalanceLedgerCheck> {
  const scope = { tenantId: identity.tenantId, legalEntityId: identity.legalEntityId,
    branchId: identity.branchId, warehouseId: identity.warehouseId }
  const balanceKey = deriveStockBalanceKey(identity)
  const [balance, movements] = await Promise.all([
    tx.stockBalance.findUnique({
      where: { tenantId_legalEntityId_branchId_warehouseId_balanceKey: { ...scope, balanceKey } },
      select: { quantityScale: true, onHandQuantityScaled: true,
        sourceMovementCount: true, status: true }
    }),
    tx.stockMovement.findMany({
      where: balanceIdentityWhere(identity),
      select: { id: true, quantityDeltaScaled: true, quantityScale: true },
      orderBy: [{ postedAt: 'asc' }, { id: 'asc' }],
      take: 10_001
    })
  ])
  if (movements.length > 10_000) {
    return { complete: false, matches: false, ledgerMovementCount: movements.length,
      projectedMovementCount: balance?.sourceMovementCount.toString() ?? null,
      ledgerQuantityScaled: null,
      projectedQuantityScaled: balance?.onHandQuantityScaled.toString() ?? null,
      scale: balance?.quantityScale ?? null }
  }
  const scale = balance?.quantityScale ?? movements[0]?.quantityScale ?? null
  let total = 0n
  if (scale !== null) {
    for (const movement of movements) {
      total = assertInventoryInt64(total + rescaleStockQuantity(
        movement.quantityDeltaScaled, movement.quantityScale, scale))
    }
  }
  const matches = balance !== null ?
    balance.status === 'CURRENT' &&
    balance.sourceMovementCount === BigInt(movements.length) &&
    balance.onHandQuantityScaled === total : movements.length === 0
  return { complete: true, matches, ledgerMovementCount: movements.length,
    projectedMovementCount: balance?.sourceMovementCount.toString() ?? null,
    ledgerQuantityScaled: total.toString(),
    projectedQuantityScaled: balance?.onHandQuantityScaled.toString() ?? null,
    scale }
}

/** Disallow interpretation of incomplete or divergent history as available stock. */
export function assertVerifiedInventoryBalance(result: InventoryBalanceLedgerCheck): void {
  if (!result.complete || !result.matches) throw new RpcFault('CONFLICT')
}
