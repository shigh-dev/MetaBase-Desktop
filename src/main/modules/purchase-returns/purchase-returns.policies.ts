// src\main\modules\purchase-returns\purchase-returns.policies.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseReturnCurrencyTotal, PurchaseReturnReason } from '../../../shared/contracts/purchase-returns'

export interface ResolvedPurchaseReturnLine {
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
  const totals = new Map<'AFN' | 'USD', bigint>()
  for (const line of lines) {
    if (!isPurchaseCurrency(line.currencyCode) || line.returnedQuantityScaled <= 0n ||
      line.returnedBaseQuantityScaled <= 0n || line.grossAmountMinor < 0n ||
      line.grossAmountMinor > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    const currencyCode = line.currencyCode
    const next = (totals.get(currencyCode) ?? 0n) + line.grossAmountMinor
    if (next > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    totals.set(currencyCode, next)
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, amount]) => ({ currencyCode,
      grossMinor: amount.toString(), taxMinor: '0', discountMinor: '0',
      totalMinor: amount.toString() }))
}

export function assertPurchaseReturnDraft(status: string, version: number, expected: number): void {
  if (status !== 'DRAFT') throw new RpcFault('INVALID_REQUEST')
  if (version !== expected) throw new RpcFault('CONFLICT')
}
