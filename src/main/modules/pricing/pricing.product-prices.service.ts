// src/main/modules/pricing/pricing.product-prices.service.ts
import { isMoneyScale } from '../../../shared/contracts/money'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import type { PriceQuoteRequest } from '../../../shared/contracts/pricing'
import { selectPriceTier, eligiblePriceTier, comparePriceTierBusinessRank, type SelectionItem } from '../../../shared/contracts/price-selection'

export interface ProductPriceTier extends SelectionItem {
  readonly unitPriceScale: number
  readonly unitPriceScaled: bigint
  readonly minimumAllowedPriceScaled: bigint | null
  readonly maximumAllowedPriceScaled: bigint | null
}

export function chooseProductPrice<T extends ProductPriceTier>(
  rows: readonly T[], request: PriceQuoteRequest, quantity: bigint, at: Date,
  unitPriceScale: number
): { state: 'MISSING' | 'REVIEW' } | { state: 'CURRENT'; item: T } {
  const item = selectPriceTier(rows, request, quantity, at)
  if (!item) return { state: 'MISSING' }
  if (rows.some(row => row.id !== item.id && eligiblePriceTier(row, request, quantity, at) &&
    comparePriceTierBusinessRank(row, item) === 0)) return { state: 'REVIEW' }
  const { unitPriceScaled: amount, minimumAllowedPriceScaled: min, maximumAllowedPriceScaled: max } = item
  if (!isMoneyScale(unitPriceScale) || item.unitPriceScale !== unitPriceScale ||
    amount < 0n || amount > INVENTORY_INT64_MAX ||
    (min !== null && (min < 0n || amount < min)) ||
    (max !== null && (max < 0n || max > INVENTORY_INT64_MAX || amount > max))) {
    return { state: 'REVIEW' }
  }
  return { state: 'CURRENT', item }
}
