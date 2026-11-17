// src/shared/contracts/money.ts
// IPC-safe representations: never send bigint values over RPC.

export const MONEY_ROUNDING_MODES = [
  'HALF_UP',
  'HALF_EVEN',
  'DOWN',
  'UP',
  'TOWARD_ZERO'
] as const

export type MoneyRoundingMode = (typeof MONEY_ROUNDING_MODES)[number]

export const MONEY_MAX_SCALE = 12
export const MONEY_MAX_MINOR_UNITS = 9

export type ScaledIntegerString = string

export interface ScaledAmount {
  readonly scaled: ScaledIntegerString
  readonly scale: number
}

export interface CurrencyAmount extends ScaledAmount {
  readonly currencyCode: string
}

export interface RationalAmount {
  readonly numerator: ScaledIntegerString
  readonly denominator: ScaledIntegerString
}

export interface MoneyAmountMinor {
  readonly currencyCode: string
  readonly amountMinor: ScaledIntegerString
}

const INT64_MIN = -(1n << 63n)
const INT64_MAX = (1n << 63n) - 1n
const INTEGER_PATTERN = /^-?(?:0|[1-9][0-9]*)$/
const DECIMAL_PATTERN = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/

export function isMoneyRecord(value: unknown):
  value is Record<string, unknown> {
  return typeof value === 'object' && value !== null &&
    !Array.isArray(value)
}

export function hasOnlyMoneyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

export function isMoneyRoundingMode(
  value: unknown
): value is MoneyRoundingMode {
  return typeof value === 'string' &&
    MONEY_ROUNDING_MODES.some((mode) => mode === value)
}

export function isMoneyScale(value: unknown): value is number {
  return Number.isInteger(value) &&
    typeof value === 'number' &&
    value >= 0 &&
    value <= MONEY_MAX_SCALE
}

export function isCurrencyMinorUnits(
  value: unknown
): value is number {
  return Number.isInteger(value) &&
    typeof value === 'number' &&
    value >= 0 &&
    value <= MONEY_MAX_MINOR_UNITS
}

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value)
}

// Signed SQLite 64-bit integer, using string transport to preserve precision.
export function isScaledIntegerString(
  value: unknown
): value is ScaledIntegerString {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 20 ||
    !INTEGER_PATTERN.test(value) ||
    value === '-0'
  ) {
    return false
  }

  try {
    const integer = BigInt(value)
    return integer >= INT64_MIN && integer <= INT64_MAX
  } catch {
    return false
  }
}

export function isNonNegativeScaledIntegerString(
  value: unknown
): value is ScaledIntegerString {
  return isScaledIntegerString(value) && BigInt(value) >= 0n
}

export function isPositiveScaledIntegerString(
  value: unknown
): value is ScaledIntegerString {
  return isScaledIntegerString(value) && BigInt(value) > 0n
}

// Human-entered decimals; scientific notation, NaN and Infinity are rejected.
export function isPlainDecimalString(value: unknown): value is string {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 48 &&
    DECIMAL_PATTERN.test(value) &&
    value !== '-0'
}

export function isScaledAmount(value: unknown): value is ScaledAmount {
  return isMoneyRecord(value) &&
    hasOnlyMoneyKeys(value, ['scaled', 'scale']) &&
    isScaledIntegerString(value.scaled) &&
    isMoneyScale(value.scale)
}

export function isCurrencyAmount(value: unknown):
  value is CurrencyAmount {
  return isMoneyRecord(value) &&
    hasOnlyMoneyKeys(value, ['scaled', 'scale', 'currencyCode']) &&
    isScaledIntegerString(value.scaled) &&
    isMoneyScale(value.scale) &&
    isCurrencyCode(value.currencyCode)
}

export function isRationalAmount(value: unknown):
  value is RationalAmount {
  return isMoneyRecord(value) &&
    hasOnlyMoneyKeys(value, ['numerator', 'denominator']) &&
    isScaledIntegerString(value.numerator) &&
    isPositiveScaledIntegerString(value.denominator)
}

export function isMoneyAmountMinor(value: unknown):
  value is MoneyAmountMinor {
  return isMoneyRecord(value) &&
    hasOnlyMoneyKeys(value, ['currencyCode', 'amountMinor']) &&
    isCurrencyCode(value.currencyCode) &&
    isScaledIntegerString(value.amountMinor)
}
