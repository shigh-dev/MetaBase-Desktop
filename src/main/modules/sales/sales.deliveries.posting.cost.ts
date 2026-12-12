// src/main/modules/sales/sales.deliveries.posting.cost.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { rescaleStockQuantity } from '../inventory/inventory.balances.projection'
import { allocateWeightedAverageIssueCost, readVerifiedWeightedAverageStock } from '../inventory/inventory.weighted-average-cost.service'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { SalesActor } from './sales.permission-definitions'

export { allocateWeightedAverageIssueCost as allocateSalesIssueCost }

export async function resolveSalesIssueCost(tx: Prisma.TransactionClient, actor: SalesActor,
  draft: StockMovementDraft): Promise<{ totalCostMinor: bigint; costCurrencyCode: string;
    valuationMethodSnapshot: 'WEIGHTED_AVERAGE' }> {
  const issueQuantity = -BigInt(draft.quantityDeltaScaled)
  if (issueQuantity <= 0n) throw new RpcFault('CONFLICT')
  const basis = await readVerifiedWeightedAverageStock(tx, actor, draft)
  const issue = rescaleStockQuantity(issueQuantity, draft.quantityScale, basis.quantityScale)
  if (issue > basis.availableQuantityScaled) throw new RpcFault('CONFLICT')
  return { totalCostMinor: allocateWeightedAverageIssueCost(basis.valueMinor, basis.quantityScaled, issue),
    costCurrencyCode: basis.currencyCode, valuationMethodSnapshot: 'WEIGHTED_AVERAGE' }
}
