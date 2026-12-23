// src/shared/contracts/price-selection.ts

import { isMoneyScale } from './money'
import type { PriceListType, PriceQuoteRequest } from './pricing'

interface Period {
  readonly effectiveFrom: Date | null
  readonly effectiveUntil: Date | null
}

export interface SelectionList extends Period {
  readonly id: string
  readonly type: PriceListType
  readonly legalEntityId: string | null
  readonly customerGroupKey: string | null
  readonly contractReference: string | null
  readonly isDefault: boolean
  readonly priority: number
}

export interface SelectionItem extends Period {
  readonly id: string
  readonly productVariantId: string | null
  readonly minimumQuantityScaled: bigint
  readonly quantityScale: number
  readonly priority: number
}

export interface SelectionUnit {
  readonly productVariantId: string | null
  readonly isSalesUnit: boolean
  readonly isPurchaseUnit: boolean
  readonly quantityScale: number
  readonly allowFractionalQuantity: boolean
  readonly quantityStepScaled: bigint | null
  readonly minimumSaleQuantityScaled: bigint | null
  readonly maximumSaleQuantityScaled: bigint | null
  readonly minimumPurchaseQuantityScaled: bigint | null
  readonly maximumPurchaseQuantityScaled: bigint | null
}

export function pricePeriodContains(at: Date, period: Period): boolean {
  return Number.isFinite(at.getTime()) &&
    (period.effectiveFrom === null || period.effectiveFrom <= at) &&
    (period.effectiveUntil === null || at < period.effectiveUntil)
}

export function eligiblePriceList(
  row: SelectionList, request: PriceQuoteRequest, at: Date
): boolean {
  const requestedType = request.type ?? 'RETAIL'
  if (!pricePeriodContains(at, row)) return false
  if (row.legalEntityId !== null && row.legalEntityId !== request.legalEntityId) return false
  if (row.type === 'CONTRACT' || row.contractReference !== null) return false
  if (row.customerGroupKey !== null && row.customerGroupKey !== (request.customerGroupKey ?? null)) return false
  if (request.priceListId) {
    if (row.id !== request.priceListId) return false
    return (row.type === 'PURCHASE_REFERENCE') === (requestedType === 'PURCHASE_REFERENCE')
  }
  return row.type === requestedType
}

export function comparePriceLists(a: SelectionList, b: SelectionList, entityId: string | null): number {
  return Number(b.legalEntityId !== null && b.legalEntityId === entityId) -
    Number(a.legalEntityId !== null && a.legalEntityId === entityId) ||
    Number(b.customerGroupKey !== null) - Number(a.customerGroupKey !== null) ||
    Number(b.isDefault) - Number(a.isDefault) ||
    b.priority - a.priority ||
    (b.effectiveFrom?.getTime() ?? 0) - (a.effectiveFrom?.getTime() ?? 0) ||
    a.id.localeCompare(b.id)
}

export function eligiblePriceTier(row: SelectionItem, request: PriceQuoteRequest, quantity: bigint, at: Date): boolean {
  return quantity > 0n && isMoneyScale(request.quantityScale) &&
    isMoneyScale(row.quantityScale) && row.minimumQuantityScaled >= 0n &&
    (row.productVariantId === null || row.productVariantId === request.productVariantId) &&
    pricePeriodContains(at, row) &&
    quantity * 10n ** BigInt(row.quantityScale) >=
      row.minimumQuantityScaled * 10n ** BigInt(request.quantityScale)
}

export function comparePriceTierBusinessRank(a: SelectionItem, b: SelectionItem): number {
  const variant = Number(b.productVariantId !== null) - Number(a.productVariantId !== null)
  if (variant !== 0) return variant
  if (a.priority !== b.priority) return b.priority - a.priority
  const left = a.minimumQuantityScaled * 10n ** BigInt(b.quantityScale)
  const right = b.minimumQuantityScaled * 10n ** BigInt(a.quantityScale)
  if (left !== right) return left > right ? -1 : 1
  return (b.effectiveFrom?.getTime() ?? 0) - (a.effectiveFrom?.getTime() ?? 0)
}

export function comparePriceTiers(a: SelectionItem, b: SelectionItem): number {
  return comparePriceTierBusinessRank(a,b) || a.id.localeCompare(b.id)
}

export function validPriceQuantity(
  rows: readonly SelectionUnit[], variantId: string | null, purchase: boolean,
  quantity: bigint, scale: number, allowFractional: boolean
): boolean {
  if (!isMoneyScale(scale) || quantity <= 0n) return false
  const eligible = rows.filter((row) => purchase ? row.isPurchaseUnit : row.isSalesUnit)
  const specific = variantId === null ? [] : eligible.filter((row) => row.productVariantId === variantId)
  const applicable = specific.length ? specific : eligible.filter((row) => row.productVariantId === null)
  if (applicable.length !== 1) return false
  const unit = applicable[0]
  if (unit.quantityScale !== scale) return false
  if ((!allowFractional || !unit.allowFractionalQuantity) && quantity % (10n ** BigInt(scale)) !== 0n) return false
  const minimum = purchase ? unit.minimumPurchaseQuantityScaled : unit.minimumSaleQuantityScaled
  const maximum = purchase ? unit.maximumPurchaseQuantityScaled : unit.maximumSaleQuantityScaled
  const step = unit.quantityStepScaled
  return (minimum === null || (minimum >= 0n && quantity >= minimum)) &&
    (maximum === null || (maximum >= 0n && quantity <= maximum)) &&
    (step === null || (step > 0n && quantity % step === 0n))
}

/** One deterministic winner for invoice quotes and product displays. */
export function selectPriceTier<T extends SelectionItem>(
  rows: readonly T[], request: PriceQuoteRequest, quantity: bigint, at: Date
): T | undefined {
  let winner: T | undefined
  for (const row of rows) {
    if (eligiblePriceTier(row, request, quantity, at) &&
        (!winner || comparePriceTiers(row, winner) < 0)) winner = row
  }
  return winner
}
