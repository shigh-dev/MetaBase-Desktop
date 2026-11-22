// src\shared\contracts\sales-validation.ts
import {
  convertInventoryQuantityExact, hasOnlyInventoryKeys, isInventoryBranchScope,
  isInventoryCode, isInventoryEventKey, isInventoryInteger, isInventoryOptional,
  isInventoryPage, isInventoryPositiveInt64, isInventoryRecord,
  isInventoryScale, isInventoryText, isInventoryTimestamp, isInventoryUuid,
  isInventoryVersion, INVENTORY_INT64_MAX
} from '../inventory-validation'

export {
  convertInventoryQuantityExact, hasOnlyInventoryKeys, isInventoryBranchScope,
  isInventoryCode, isInventoryEventKey, isInventoryInteger, isInventoryOptional,
  isInventoryPage, isInventoryPositiveInt64, isInventoryRecord,
  isInventoryScale, isInventoryText, isInventoryTimestamp, isInventoryUuid,
  isInventoryVersion, INVENTORY_INT64_MAX
}

export const SALES_CURRENCIES = ['AFN', 'USD'] as const
export type SalesCurrency = (typeof SALES_CURRENCIES)[number]

export function isSalesCurrency(value: unknown): value is SalesCurrency {
  return typeof value === 'string' && SALES_CURRENCIES.some((code) => code === value)
}

export function isSalesOptionalNote(value: unknown, maximum = 1000): value is string | null {
  return value === null || isInventoryText(value, maximum)
}

export function isSalesDraftQuantity(value: unknown): value is string {
  return isInventoryPositiveInt64(value)
}

export function isSalesExactBaseQuantity(input: {
  readonly orderedQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
}): string | null {
  const result = convertInventoryQuantityExact({
    quantityScaled: input.orderedQuantityScaled,
    quantityScale: input.quantityScale,
    baseQuantityScale: input.baseQuantityScale,
    numerator: input.conversionNumerator,
    denominator: input.conversionDenominator
  })
  return result !== null && BigInt(result) > 0n ? result : null
}
