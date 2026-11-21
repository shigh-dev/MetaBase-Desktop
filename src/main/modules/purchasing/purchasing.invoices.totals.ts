// src\main\modules\purchasing\purchasing.invoices.totals.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { exactPurchaseSubtotalMinor, isPurchaseCurrency } from
  '../../../shared/contracts/purchasing-validation'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

export interface PurchaseInvoiceMoneyLine {
  readonly currencyCode: string
  readonly quantityScaled: bigint
  readonly quantityScale: number
  readonly unitPriceScaled: bigint
  readonly unitPriceScale: number
  readonly grossMinor: bigint
  readonly taxMinor: bigint
  readonly discountMinor: bigint
  readonly lineTotalMinor: bigint
}

export function invoiceAmountForQuantity(input: {
  readonly quantityScaled: bigint
  readonly quantityScale: number
  readonly unitPriceScaled: bigint
  readonly unitPriceScale: number
  readonly currencyMinorUnits: number
}): bigint {
  const amount = exactPurchaseSubtotalMinor(input.quantityScaled.toString(),
    input.quantityScale, input.unitPriceScaled.toString(),
    input.unitPriceScale, input.currencyMinorUnits)
  if (amount === null) throw new RpcFault('INVALID_REQUEST')
  return amount
}

export function calculatePurchaseInvoiceTotals(
  lines: readonly PurchaseInvoiceMoneyLine[]
): readonly { currencyCode: PurchaseCurrency; grossMinor: string;
  taxMinor: string; discountMinor: string; totalMinor: string }[] {
  if (lines.length < 1 || lines.length > 100) throw new RpcFault('INVALID_REQUEST')
  const byCurrency = new Map<PurchaseCurrency, bigint>()
  for (const item of lines) {
    if (!isPurchaseCurrency(item.currencyCode) || item.quantityScaled <= 0n ||
      item.unitPriceScaled < 0n || item.grossMinor < 0n ||
      item.discountMinor !== 0n || item.taxMinor !== 0n ||
      item.grossMinor !== item.lineTotalMinor) throw new RpcFault('INVALID_REQUEST')
    const next = (byCurrency.get(item.currencyCode) ?? 0n) + item.grossMinor
    if (next > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    byCurrency.set(item.currencyCode, next)
  }
  return [...byCurrency.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, amount]) => ({ currencyCode,
      grossMinor: amount.toString(), discountMinor: '0', taxMinor: '0',
      totalMinor: amount.toString() }))
}
