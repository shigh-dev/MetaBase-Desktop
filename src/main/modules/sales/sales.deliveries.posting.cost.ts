// src/main/modules/sales/sales.deliveries.posting.cost.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { readVerifiedWeightedAverageStock } from '../inventory/inventory.weighted-average-cost.service'
import { valueAvailableIssue } from '../inventory/inventory.adjustment.valuation'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { SalesActor } from './sales.permission-definitions'

export { allocateWeightedAverageIssueCost as allocateSalesIssueCost } from '../inventory/inventory.weighted-average-cost.service'

export async function resolveSalesIssueCost(tx: Prisma.TransactionClient, actor: SalesActor,
  draft: StockMovementDraft): Promise<{ totalCostMinor: bigint; costCurrencyCode: string;
    valuationMethodSnapshot: 'WEIGHTED_AVERAGE' }> {
  const issueQuantity = -BigInt(draft.quantityDeltaScaled)
  if (issueQuantity <= 0n) throw new RpcFault('CONFLICT')
  const basis = await readVerifiedWeightedAverageStock(tx, actor, draft)
  return valueAvailableIssue(basis, issueQuantity, draft.quantityScale)
}
