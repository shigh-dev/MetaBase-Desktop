// src/main/modules/purchase-returns/purchase-returns.policies.ts
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseReturnCurrencyTotal, PurchaseReturnReason } from '../../../shared/contracts/purchase-returns'

import { isValidReturnMoney } from '../../../shared/contracts/purchase-return-calculations'
import type { PurchaseReturnMoney } from '../../../shared/contracts/purchase-return-calculations'

export interface ResolvedPurchaseReturnLine extends PurchaseReturnMoney {
  readonly originalPurchaseInvoiceLineId: string
  readonly lineKey: string
  readonly reason: PurchaseReturnReason
  readonly disposition: 'RETURN_TO_SUPPLIER'
  readonly returnedQuantityScaled: bigint
  readonly returnedBaseQuantityScaled: bigint
  readonly grossAmountMinor: bigint
  readonly currencyCode: string
  readonly warehouseId: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: bigint
  readonly conversionDenominator: bigint
  readonly unitPriceScaled: bigint
  readonly unitPriceScale: number
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly productCodeSnapshot: string | null
  readonly productNameSnapshot: string
  readonly variantKeySnapshot: string | null
  readonly variantNameSnapshot: string | null
  readonly unitCodeSnapshot: string | null
  readonly unitNameSnapshot: string | null
}

export function calculatePurchaseReturnTotals(
  lines: readonly ResolvedPurchaseReturnLine[]
): readonly PurchaseReturnCurrencyTotal[] {
  if (lines.length < 1 || lines.length > 100) throw new RpcFault('INVALID_REQUEST')
  const totals = new Map<PurchaseCurrency, PurchaseReturnMoney>()
  for (const line of lines) {
    if (!isPurchaseCurrency(line.currencyCode) || line.returnedQuantityScaled <= 0n ||
      line.returnedBaseQuantityScaled <= 0n || !isValidReturnMoney(line)) throw new RpcFault('INVALID_REQUEST')
    const currencyCode = line.currencyCode
    const prior = totals.get(currencyCode)
    const next: PurchaseReturnMoney = {
      grossAmountMinor: (prior?.grossAmountMinor ?? 0n) + line.grossAmountMinor,
      discountMinor: (prior?.discountMinor ?? 0n) + line.discountMinor,
      taxMinor: (prior?.taxMinor ?? 0n) + line.taxMinor,
      lineTotalMinor: (prior?.lineTotalMinor ?? 0n) + line.lineTotalMinor
    }
    if (!isValidReturnMoney(next) || next.grossAmountMinor > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    totals.set(currencyCode, next)
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, amount]) => ({ currencyCode,
      grossMinor: amount.grossAmountMinor.toString(), taxMinor: amount.taxMinor.toString(),
      discountMinor: amount.discountMinor.toString(), totalMinor: amount.lineTotalMinor.toString() }))
}

export function assertPurchaseReturnDraft(status: string, version: number, expected: number): void {
  if (status !== 'DRAFT') throw new RpcFault('INVALID_REQUEST')
  if (version !== expected) throw new RpcFault('CONFLICT')
}
