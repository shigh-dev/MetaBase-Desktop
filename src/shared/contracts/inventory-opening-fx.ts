// src/shared/contracts/inventory-opening-fx.ts
// Decimal exchange rate: one unit of the input currency in accounting currency.
import { isCurrencyCode } from './money'
import { INVENTORY_INT64_MAX, hasExactInventoryKeys, isInventoryRecord, isInventoryUuid } from './inventory-validation'
import { normalizeMoneyDigits } from './money-input'

export interface OpeningCurrency {
  readonly code: string
  readonly minorUnits: number
  readonly rate: string | null
  readonly rateId: string | null
}
export interface OpeningCurrencyConfig { readonly baseCurrencyCode: string; readonly currencies: readonly OpeningCurrency[] }
export interface OpeningFx {
  readonly baseCurrencyCode: string
  readonly sourceScale: number
  readonly baseScale: number
  readonly rate: string
}
export function isOpeningScale(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6
}
export function parseOpeningRate(value: string): string | null {
  if (value.length > 32) return null
  const raw = normalizeMoneyDigits(value.trim()).replace(/٫/g, '.')
  if (!/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,12})?$/.test(raw)) return null
  const [whole, fraction = ''] = raw.split('.')
  const tail = fraction.replace(/0+$/, '')
  return whole === '0' && !tail ? null : tail ? whole + '.' + tail : whole
}
export function isOpeningFx(value: unknown): value is OpeningFx {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['baseCurrencyCode','sourceScale','baseScale','rate']) &&
    isCurrencyCode(value.baseCurrencyCode) && isOpeningScale(value.sourceScale) && isOpeningScale(value.baseScale) &&
    typeof value.rate === 'string' && parseOpeningRate(value.rate) === value.rate
}
// Database rates are positive, exact rationals. Preserve the older snapshot
// validator for documents written before centrally managed rates existed.
export function openingRateFraction(value: string) {
  const rate = parseOpeningRate(value)
  if (!rate) return null
  const [whole, fraction = ''] = rate.split('.')
  const numerator = BigInt(whole + fraction)
  const denominator = 10n ** BigInt(fraction.length)
  let a = numerator
  let b = denominator
  while (b !== 0n) {
    const next = a % b
    a = b
    b = next
  }
  if (numerator / a > INVENTORY_INT64_MAX) return null
  return { rate, rateNumerator: numerator / a, rateDenominator: denominator / a }
}

export function isOpeningCurrencyConfig(value: unknown): value is OpeningCurrencyConfig {
  if (!isInventoryRecord(value) || !isCurrencyCode(value.baseCurrencyCode) || !Array.isArray(value.currencies))
    return false
  const seen = new Set<string>()
  for (const row of value.currencies) {
    if (!isInventoryRecord(row) || !isCurrencyCode(row.code) || !isOpeningScale(row.minorUnits) || seen.has(row.code))
      return false
    seen.add(row.code)
    if (row.code === value.baseCurrencyCode) {
      if (row.rate !== '1' || row.rateId !== null) return false
    } else if (row.rate === null) {
      if (row.rateId !== null) return false
    } else if (typeof row.rate !== 'string' || openingRateFraction(row.rate)?.rate !== row.rate || !isInventoryUuid(row.rateId)) {
      return false
    }
  }
  return seen.has(value.baseCurrencyCode)
}

export function makeOpeningFx(config: OpeningCurrencyConfig | null, code: string): OpeningFx | null {
  const source = config?.currencies.find(c => c.code === code)
  const base = config?.currencies.find(c => c.code === config.baseCurrencyCode)
  if (!source?.rate || !base) return null
  return { baseCurrencyCode: base.code, sourceScale: source.minorUnits, baseScale: base.minorUnits, rate: source.rate }
}

export function calculateOpeningFx(cost: bigint, quantity: bigint, scale: number, fx: OpeningFx) {
  if (!isOpeningFx(fx) || cost <= 0n || cost > INVENTORY_INT64_MAX || quantity <= 0n ||
    quantity > INVENTORY_INT64_MAX || !Number.isInteger(scale) || scale < 0 || scale > 18) return null
  const [whole, fraction = ''] = fx.rate.split('.')
  const numerator = BigInt(whole + fraction) * 10n ** BigInt(fx.baseScale)
  const denominator = 10n ** BigInt(fraction.length + fx.sourceScale)
  const round = (n: bigint, d: bigint) => (n + d / 2n) / d
  const unit = round(cost * numerator, denominator)
  const total = round(cost * numerator * quantity, denominator * 10n ** BigInt(scale))
  if (unit > INVENTORY_INT64_MAX || total <= 0n || total > INVENTORY_INT64_MAX) return null
  return { unit, total }
}

export function formatOpeningMinor(amount: bigint, scale: number): string {
  const digits = amount.toString().padStart(scale + 1, '0')
  return scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits
}

/** Convert a verified receipt total into a suggested cost per whole unit (minor currency units). */
export function suggestOpeningUnitCost(totalMinor: bigint, quantityScaled: bigint, quantityScale: number): string | null {
  if (totalMinor <= 0n || totalMinor > INVENTORY_INT64_MAX || quantityScaled <= 0n ||
    quantityScaled > INVENTORY_INT64_MAX || !Number.isInteger(quantityScale) || quantityScale < 0 || quantityScale > 18) return null
  const value = (totalMinor * 10n ** BigInt(quantityScale) + quantityScaled / 2n) / quantityScaled
  return value > 0n && value <= INVENTORY_INT64_MAX ? value.toString() : null
}
