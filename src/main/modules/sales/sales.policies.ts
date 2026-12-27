// src\main\modules\sales\sales.policies.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { calculateSalesDraftTotals } from '../../../shared/contracts/sales/sales-draft-totals'
import type { SalesDraftCurrencyTotal } from '../../../shared/contracts/sales/sales-draft-totals'
import type { SalesOrderLineDraft } from '../../../shared/contracts/sales/sales-orders'

export interface ResolvedSalesOrderLine {
  readonly input: SalesOrderLineDraft
  readonly productCode: string
  readonly productName: string
  readonly variantKey: string
  readonly variantName: string | null
  readonly unitOwnerKey: string
  readonly unitCode: string
  readonly unitName: string
  readonly orderedBaseQuantityScaled: bigint
  readonly unitPriceScaled: bigint
  readonly unitPriceScale: number
  readonly grossAmountMinor: bigint
  readonly priceListItemId: string | null
  readonly priceListId: string | null
  readonly requiresLotTracking: boolean
  readonly requiresSerialTracking: boolean
  readonly requiresExpiryCheck: boolean
}

export function draftSalesTotals(
  lines: readonly ResolvedSalesOrderLine[]
): readonly SalesDraftCurrencyTotal[] {
  const totals = calculateSalesDraftTotals(lines.map((line) => ({
    currencyCode: line.input.currencyCode,
    subtotalMinor: line.grossAmountMinor.toString()
  })))
  if (!totals) throw new RpcFault('INVALID_REQUEST')
  return totals
}

export function ensureDraftSalesOrder(status: string, version: number, expected: number): void {
  if (status !== 'DRAFT') throw new RpcFault('INVALID_REQUEST')
  if (version !== expected) throw new RpcFault('CONFLICT')
}
