// src/main/modules/purchasing/purchasing.invoices.totals.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { exactPurchaseSubtotalMinor, isPurchaseCurrency } from
  '../../../shared/contracts/purchasing-validation'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

import { isInvoiceLabor, laborAmount } from '../../../shared/contracts/invoice-labor'
import type { InvoiceLabor } from '../../../shared/contracts/invoice-labor'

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
  lines: readonly PurchaseInvoiceMoneyLine[], labor?: InvoiceLabor
): readonly { currencyCode: PurchaseCurrency; grossMinor: string;
  taxMinor: string; discountMinor: string; totalMinor: string; laborFeeMinor?: string }[] {
  if (lines.length < 1 || lines.length > 100) throw new RpcFault('INVALID_REQUEST')
  const byCurrency = new Map<PurchaseCurrency, { gross: bigint; discount: bigint; tax: bigint; total: bigint }>()
  for (const item of lines) {
    if (!isPurchaseCurrency(item.currencyCode) || item.quantityScaled <= 0n || item.unitPriceScaled < 0n ||
      item.grossMinor < 0n || item.discountMinor < 0n || item.discountMinor > item.grossMinor ||
      item.taxMinor < 0n || item.lineTotalMinor !== item.grossMinor - item.discountMinor + item.taxMinor) throw new RpcFault('INVALID_REQUEST')
    const old = byCurrency.get(item.currencyCode) ?? { gross: 0n, discount: 0n, tax: 0n, total: 0n }
    const next = { gross: old.gross + item.grossMinor, discount: old.discount + item.discountMinor,
      tax: old.tax + item.taxMinor, total: old.total + item.lineTotalMinor }
    if (Object.values(next).some(v => v < 0n || v > INVENTORY_INT64_MAX)) throw new RpcFault('INVALID_REQUEST')
    byCurrency.set(item.currencyCode, next)
  }
  if (labor !== undefined && (!isInvoiceLabor(labor) || !isPurchaseCurrency(labor.currencyCode) || !byCurrency.has(labor.currencyCode))) throw new RpcFault('INVALID_REQUEST')
  if (byCurrency.size > 2) throw new RpcFault('INVALID_REQUEST')
  return [...byCurrency.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currencyCode, amount]) => {
    const fee = laborAmount(labor, currencyCode), total = amount.total + fee
    if (total > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    return { currencyCode, grossMinor: amount.gross.toString(), discountMinor: amount.discount.toString(), taxMinor: amount.tax.toString(), totalMinor: total.toString(), ...(fee > 0n ? { laborFeeMinor: fee.toString() } : {}) }
  })
}

export function purchaseLineDiscount(gross: bigint, basisPoints: number): bigint {
  if (gross < 0n || gross > INVENTORY_INT64_MAX || !Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 9999)
    throw new RpcFault('INVALID_REQUEST')
  return (gross * BigInt(basisPoints) + 5000n) / 10000n
}
