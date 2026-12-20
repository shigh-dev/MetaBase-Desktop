// Decimal exchange rate: one unit of the input currency in accounting currency.
import { isCurrencyCode } from './money'
import { INVENTORY_INT64_MAX, hasExactInventoryKeys, isInventoryRecord } from './inventory-validation'
import { normalizeMoneyDigits } from './money-input'

export interface OpeningCurrency { readonly code: string; readonly minorUnits: number }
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
export function isOpeningCurrencyConfig(value: unknown): value is OpeningCurrencyConfig {
  return isInventoryRecord(value) && isCurrencyCode(value.baseCurrencyCode) && Array.isArray(value.currencies) &&
    value.currencies.every(row => isInventoryRecord(row) && isCurrencyCode(row.code) && isOpeningScale(row.minorUnits)) &&
    new Set(value.currencies.map(row => row.code)).size === value.currencies.length &&
    value.currencies.some(row => row.code === value.baseCurrencyCode)
}
export function makeOpeningFx(config: OpeningCurrencyConfig | null, code: string, rate: string): OpeningFx | null {
  const source = config?.currencies.find(c => c.code === code)
  const base = config?.currencies.find(c => c.code === config.baseCurrencyCode)
  if (!source || !base) return null
  const normalized = code === base.code ? '1' : parseOpeningRate(rate)
  return normalized === null ? null : { baseCurrencyCode: base.code, sourceScale: source.minorUnits, baseScale: base.minorUnits, rate: normalized }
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
