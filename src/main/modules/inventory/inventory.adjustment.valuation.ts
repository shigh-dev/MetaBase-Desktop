// src/main/modules/inventory/inventory.adjustment.valuation.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { rescaleStockQuantity, assertInventoryInt64 } from './inventory.balances.projection'
import type { VerifiedWeightedAverageStock } from './inventory.weighted-average-cost.service'

export function allocateWeightedAverageIssueCost(value: bigint, quantity: bigint, issue: bigint): bigint {
  if (value < 0n || quantity <= 0n || issue <= 0n || issue > quantity) throw new RpcFault('CONFLICT')
  return assertInventoryInt64((value * issue + quantity / 2n) / quantity)
}

export function valueAvailableIssue(
  stock: Pick<VerifiedWeightedAverageStock, 'quantityScale' | 'quantityScaled' | 'availableQuantityScaled' | 'valueMinor' | 'currencyCode'>,
  quantity: bigint, scale: number
): { totalCostMinor: bigint; costCurrencyCode: string; valuationMethodSnapshot: 'WEIGHTED_AVERAGE' } {
  const issue = rescaleStockQuantity(quantity, scale, stock.quantityScale)
  if (issue <= 0n || stock.availableQuantityScaled < 0n ||
    stock.availableQuantityScaled > stock.quantityScaled || issue > stock.availableQuantityScaled) {
    throw new RpcFault('CONFLICT')
  }
  return { totalCostMinor: allocateWeightedAverageIssueCost(stock.valueMinor, stock.quantityScaled, issue),
    costCurrencyCode: stock.currencyCode, valuationMethodSnapshot: 'WEIGHTED_AVERAGE' }
}
