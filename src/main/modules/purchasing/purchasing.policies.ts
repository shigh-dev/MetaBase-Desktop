// Repo: src/main/modules/purchasing/purchasing.policies.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { exactPurchaseSubtotalMinor } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseOrderLineDraft } from '../../../shared/contracts/purchase-orders'

export interface ResolvedPurchaseOrderLine {
  readonly input: PurchaseOrderLineDraft
  readonly productCode: string
  readonly productName: string
  readonly variantKey: string
  readonly variantName: string | null
  readonly unitOwnerKey: string
  readonly unitCode: string
  readonly unitName: string
  readonly baseQuantityScaled: bigint
  readonly subtotalMinor: bigint
  readonly priceListId?: string | null
  readonly priceListItemId?: string | null
  readonly requiresLotTracking: boolean
  readonly requiresSerialTracking: boolean
  readonly requiresExpiryDate: boolean
}

export interface PurchaseCurrencyTotal {
  readonly currencyCode: PurchaseCurrency
  readonly subtotalMinor: string
  readonly totalMinor: string
}

export function resolvePurchaseSubtotal(
  line: PurchaseOrderLineDraft, minorUnits: number
): bigint {
  const subtotal = exactPurchaseSubtotalMinor(
    line.orderedQuantityScaled, line.quantityScale,
    line.unitPriceScaled, line.unitPriceScale, minorUnits
  )
  if (subtotal === null) throw new RpcFault('INVALID_PAYLOAD')
  return subtotal
}

/** No guessed tax, discount, exchange-rate or credit posting in Phase B. */
export function calculateDraftPurchaseTotals(
  lines: readonly ResolvedPurchaseOrderLine[]
): readonly PurchaseCurrencyTotal[] {
  const totals = new Map<PurchaseCurrency, bigint>()
  for (const line of lines) {
    const next = (totals.get(line.input.currencyCode) ?? 0n) + line.subtotalMinor
    if (next > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_PAYLOAD')
    totals.set(line.input.currencyCode, next)
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(
    ([currencyCode, total]) => ({ currencyCode, subtotalMinor: total.toString(),
      totalMinor: total.toString() })
  )
}

/** No posting/approval/receipt operation is implemented by this draft policy. */
export function requireDraftOrder(status: string, version: number, expectedVersion: number): void {
  if (status !== 'DRAFT') throw new RpcFault('INVALID_REQUEST')
  if (version !== expectedVersion) throw new RpcFault('CONFLICT')
}

/** Static, non-sensitive reason for a rejected purchase. The public RPC code stays compatible. */
export class PurchaseStageFault extends RpcFault {
  constructor(code: ConstructorParameters<typeof RpcFault>[0], readonly reason: string) { super(code) }
}
