// Repo: src/shared/contracts/purchasing-validation.ts
import {
  convertInventoryQuantityExact,
  hasOnlyInventoryKeys,
  isInventoryCode,
  isInventoryEventKey,
  isInventoryInteger,
  isInventoryOptional,
  isInventoryPage,
  isInventoryPositiveInt64,
  isInventoryRecord,
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryText,
  isInventoryTimestamp,
  isInventoryUuid,
  isInventoryVersion,
  INVENTORY_INT64_MAX
} from './inventory-validation'

export {
  convertInventoryQuantityExact,
  hasOnlyInventoryKeys,
  isInventoryCode,
  isInventoryEventKey,
  isInventoryInteger,
  isInventoryOptional,
  isInventoryPage,
  isInventoryPositiveInt64,
  isInventoryRecord,
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryText,
  isInventoryTimestamp,
  isInventoryUuid,
  isInventoryVersion
}

export const PURCHASE_CURRENCIES = ['AFN', 'USD'] as const
export type PurchaseCurrency = (typeof PURCHASE_CURRENCIES)[number]

export function isPurchaseCurrency(value: unknown): value is PurchaseCurrency {
  return typeof value === 'string' && PURCHASE_CURRENCIES.includes(value as PurchaseCurrency)
}

export function isPurchaseBranchScope(value: unknown): value is {
  readonly legalEntityId: string
  readonly branchId: string
} {
  return isInventoryRecord(value) && isInventoryUuid(value.legalEntityId) &&
    isInventoryUuid(value.branchId)
}

/** All money values in renderer requests must be decimal integer strings, never JS floats. */
export function isPurchaseNonnegativeInt64(value: unknown): value is string {
  return isInventorySignedInt64(value) && BigInt(value) >= 0n
}

/** Explicitly reject amounts that need implicit rounding. */
export function exactPurchaseSubtotalMinor(
  quantityScaled: string,
  quantityScale: number,
  unitPriceScaled: string,
  unitPriceScale: number,
  minorUnits: number
): bigint | null {
  if (!isInventoryPositiveInt64(quantityScaled) || !isInventoryScale(quantityScale) ||
    !isPurchaseNonnegativeInt64(unitPriceScaled) || !isInventoryScale(unitPriceScale) ||
    !isInventoryInteger(minorUnits, 0, 6)) return null
  const numerator = BigInt(quantityScaled) * BigInt(unitPriceScaled) *
    10n ** BigInt(minorUnits)
  const denominator = 10n ** BigInt(quantityScale + unitPriceScale)
  if (numerator % denominator !== 0n) return null
  const result = numerator / denominator
  return result <= INVENTORY_INT64_MAX ? result : null
}

export function isPurchaseOptionalNote(value: unknown, limit = 500): value is string | null {
  return value === null || isInventoryText(value, limit)
}
