import { isCurrencyCode } from '../money'
// src/shared/contracts/sales/sales-draft-totals.ts
import { INVENTORY_INT64_MAX } from '../inventory-validation'
import type { SalesCurrency } from './sales-validation'

export interface SalesDraftMoneyLine {
  readonly currencyCode: SalesCurrency
  readonly subtotalMinor: string
}

export interface SalesDraftCurrencyTotal {
  readonly currencyCode: SalesCurrency
  readonly grossAmountMinor: string
  readonly estimatedTotalMinor: string
  readonly taxCalculationStatus: 'PENDING'
}

export function calculateSalesDraftTotals(
  lines: readonly SalesDraftMoneyLine[]
): readonly SalesDraftCurrencyTotal[] | null {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 100) return null
  const totals = new Map<SalesCurrency, bigint>()
  for (const line of lines) {
    if (!line || (!isCurrencyCode(line.currencyCode)) ||
      typeof line.subtotalMinor !== 'string' ||
      !/^(0|[1-9][0-9]{0,18})$/.test(line.subtotalMinor)) return null
    const amount = BigInt(line.subtotalMinor)
    if (amount > INVENTORY_INT64_MAX) return null
    const next = (totals.get(line.currencyCode) ?? 0n) + amount
    if (next > INVENTORY_INT64_MAX) return null
    totals.set(line.currencyCode, next)
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(
    ([currencyCode, amount]) => ({
      currencyCode, grossAmountMinor: amount.toString(),
      estimatedTotalMinor: amount.toString(), taxCalculationStatus: 'PENDING' as const
    })
  )
}
