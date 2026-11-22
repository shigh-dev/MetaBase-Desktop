// src\shared\contracts\purchase-return-calculations.ts
import {
  convertInventoryQuantityExact, exactPurchaseSubtotalMinor,
  isInventoryPositiveInt64, isInventoryScale, isPurchaseNonnegativeInt64
} from './purchasing-validation'

export interface PurchaseReturnQuantityBasis {
  readonly returnedQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
}

export function exactReturnBaseQuantity(input: PurchaseReturnQuantityBasis): bigint | null {
  if (!isInventoryPositiveInt64(input.returnedQuantityScaled) ||
    !isInventoryScale(input.quantityScale) || !isInventoryScale(input.baseQuantityScale) ||
    !isInventoryPositiveInt64(input.conversionNumerator) ||
    !isInventoryPositiveInt64(input.conversionDenominator)) return null
  const converted = convertInventoryQuantityExact({
    quantityScaled: input.returnedQuantityScaled,
    quantityScale: input.quantityScale,
    baseQuantityScale: input.baseQuantityScale,
    numerator: input.conversionNumerator,
    denominator: input.conversionDenominator
  })
  return converted === null || BigInt(converted) <= 0n ? null : BigInt(converted)
}

export function exactReturnAmountMinor(input: {
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly minorUnits: number
}): bigint | null {
  if (!isPurchaseNonnegativeInt64(input.unitPriceScaled)) return null
  return exactPurchaseSubtotalMinor(
    input.quantityScaled, input.quantityScale,
    input.unitPriceScaled, input.unitPriceScale, input.minorUnits
  )
}

export function availableReturnQuantity(input: {
  readonly invoicedQuantityScaled: bigint
  readonly alreadyReturnedScaled: readonly bigint[]
}): bigint | null {
  if (input.invoicedQuantityScaled <= 0n) return null
  let used = 0n
  for (const quantity of input.alreadyReturnedScaled) {
    if (quantity <= 0n) return null
    used += quantity
    if (used > input.invoicedQuantityScaled) return null
  }
  return input.invoicedQuantityScaled - used
}
