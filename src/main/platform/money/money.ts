// src/main/platform/money/money.ts
// Precision-safe financial operations for SQLite/Prisma bigint amounts.

import type {
  MoneyRoundingMode,
  ScaledAmount
} from '../../../shared/contracts/money'

import {
  isCurrencyMinorUnits,
  isMoneyScale,
  isPlainDecimalString,
  isScaledIntegerString
} from '../../../shared/contracts/money'

import {
  divideRounded,
  MoneyCalculationError
} from './rounding'

export const SQLITE_INT64_MIN = -(1n << 63n)
export const SQLITE_INT64_MAX = (1n << 63n) - 1n

function assertScale(scale: number): void {
  if (!isMoneyScale(scale)) {
    throw new MoneyCalculationError('MONEY_SCALE_INVALID')
  }
}

export function powerOfTen(scale: number): bigint {
  assertScale(scale)
  return 10n ** BigInt(scale)
}

export function assertSqliteInt64(value: bigint): bigint {
  if (value < SQLITE_INT64_MIN || value > SQLITE_INT64_MAX) {
    throw new MoneyCalculationError('MONEY_INT64_OUT_OF_RANGE')
  }
  return value
}

export function parseScaledInteger(value: string): bigint {
  if (!isScaledIntegerString(value)) {
    throw new MoneyCalculationError('MONEY_INTEGER_INVALID')
  }
  return BigInt(value)
}

/** Parses a plain decimal exactly, without silent rounding. */
export function parseDecimalExact(
  text: string,
  scale: number
): bigint {
  assertScale(scale)

  if (!isPlainDecimalString(text)) {
    throw new MoneyCalculationError('MONEY_DECIMAL_INVALID')
  }

  const negative = text[0] === '-'
  const unsigned = negative ? text.slice(1) : text
  const [whole, fraction = ''] = unsigned.split('.')

  if (fraction.length > scale) {
    throw new MoneyCalculationError('MONEY_DECIMAL_PRECISION_EXCEEDED')
  }

  const result = BigInt(whole) * powerOfTen(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')

  return assertSqliteInt64(negative ? -result : result)
}

/** Returns a canonical decimal without exponent notation. */
export function formatScaledDecimal(
  scaled: bigint,
  scale: number,
  trimTrailingZeros = true
): string {
  assertScale(scale)

  const negative = scaled < 0n
  const absolute = negative ? -scaled : scaled
  const factor = powerOfTen(scale)
  const whole = absolute / factor

  if (scale === 0) {
    return `${negative ? '-' : ''}${whole}`
  }

  const fraction = (absolute % factor)
    .toString()
    .padStart(scale, '0')

  const outputFraction = trimTrailingZeros
    ? fraction.replace(/0+$/, '')
    : fraction

  return `${negative ? '-' : ''}${whole}${
    outputFraction.length > 0 ? `.${outputFraction}` : ''
  }`
}

export function rescaleAmount(
  scaled: bigint,
  fromScale: number,
  toScale: number,
  roundingMode: MoneyRoundingMode
): bigint {
  assertScale(fromScale)
  assertScale(toScale)

  if (fromScale === toScale) return assertSqliteInt64(scaled)

  const result = fromScale < toScale
    ? scaled * powerOfTen(toScale - fromScale)
    : divideRounded(
        scaled,
        powerOfTen(fromScale - toScale),
        roundingMode
      )

  return assertSqliteInt64(result)
}

export function toCurrencyMinorUnits(
  unitPriceScaled: bigint,
  unitPriceScale: number,
  currencyMinorUnits: number,
  roundingMode: MoneyRoundingMode
): bigint {
  if (!isCurrencyMinorUnits(currencyMinorUnits)) {
    throw new MoneyCalculationError('MONEY_MINOR_UNITS_INVALID')
  }
  return rescaleAmount(
    unitPriceScaled,
    unitPriceScale,
    currencyMinorUnits,
    roundingMode
  )
}

export function calculateLineSubtotalMinor(input: {
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly currencyMinorUnits: number
  readonly roundingMode: MoneyRoundingMode
}): bigint {
  assertScale(input.unitPriceScale)
  assertScale(input.quantityScale)

  if (!isCurrencyMinorUnits(input.currencyMinorUnits)) {
    throw new MoneyCalculationError('MONEY_MINOR_UNITS_INVALID')
  }

  const unitPrice = parseScaledInteger(input.unitPriceScaled)
  const quantity = parseScaledInteger(input.quantityScaled)

  if (unitPrice < 0n || quantity <= 0n) {
    throw new MoneyCalculationError('MONEY_PRICE_OR_QUANTITY_INVALID')
  }

  const totalScale = input.unitPriceScale + input.quantityScale
  const product = unitPrice * quantity

  // Avoid requesting a powerOfTen above MONEY_MAX_SCALE; the intermediate
  // exponent may be up to 24 when multiplying price by quantity.
  const exponent = Math.abs(totalScale - input.currencyMinorUnits)
  const factor = 10n ** BigInt(exponent)

  const result = totalScale > input.currencyMinorUnits
    ? divideRounded(product, factor, input.roundingMode)
    : product * factor

  return assertSqliteInt64(result)
}

export function addMoneyAmounts(
  amounts: readonly bigint[]
): bigint {
  const total = amounts.reduce(
    (sum, amount) => sum + amount,
    0n
  )
  return assertSqliteInt64(total)
}

export function scaledAmountForRpc(
  scaled: bigint,
  scale: number
): ScaledAmount {
  assertScale(scale)
  assertSqliteInt64(scaled)
  return { scaled: scaled.toString(), scale }
}
