// src/shared/contracts/purchase-return-calculations.ts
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

export interface PurchaseReturnMoney {
  readonly grossAmountMinor: bigint
  readonly discountMinor: bigint
  readonly taxMinor: bigint
  readonly lineTotalMinor: bigint
}

export function isValidReturnMoney(value: PurchaseReturnMoney): boolean {
  const { grossAmountMinor: gross, discountMinor: discount, taxMinor: tax, lineTotalMinor: total } = value
  const max = 9_223_372_036_854_775_807n
  return gross >= 0n && gross <= max && discount >= 0n && discount <= gross &&
    tax >= 0n && tax <= max && (gross !== discount || tax === 0n) &&
    total >= 0n && total <= max && total === gross - discount + tax
}

export function allocatePurchaseReturnMoney(source: PurchaseReturnMoney,
  previous: PurchaseReturnMoney, gross: bigint): PurchaseReturnMoney | null {
  if (!isValidReturnMoney(source) || !isValidReturnMoney(previous) || gross < 0n ||
    previous.grossAmountMinor + gross > source.grossAmountMinor) return null
  const net = source.grossAmountMinor - source.discountMinor
  const cumulative = (amount: bigint): PurchaseReturnMoney => {
    const discount = source.grossAmountMinor === 0n ? 0n : amount * source.discountMinor / source.grossAmountMinor
    const taxable = amount - discount
    const tax = net === 0n ? 0n : taxable * source.taxMinor / net
    return { grossAmountMinor: amount, discountMinor: discount, taxMinor: tax,
      lineTotalMinor: taxable + tax }
  }
  const before = cumulative(previous.grossAmountMinor)
  if (before.discountMinor !== previous.discountMinor || before.taxMinor !== previous.taxMinor ||
    before.lineTotalMinor !== previous.lineTotalMinor) return null
  const after = cumulative(previous.grossAmountMinor + gross)
  const result: PurchaseReturnMoney = { grossAmountMinor: gross,
    discountMinor: after.discountMinor - before.discountMinor,
    taxMinor: after.taxMinor - before.taxMinor, lineTotalMinor: after.lineTotalMinor - before.lineTotalMinor }
  return isValidReturnMoney(result) ? result : null
}
