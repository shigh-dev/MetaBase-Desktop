// src/main/platform/money/rounding.ts

import type {
  MoneyRoundingMode
} from '../../../shared/contracts/money'

import {
  isMoneyRoundingMode
} from '../../../shared/contracts/money'

export class MoneyCalculationError extends Error {
  constructor(public readonly code: string) {
    super(code)
    this.name = 'MoneyCalculationError'
  }
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value
}

export function divideRounded(
  numerator: bigint,
  denominator: bigint,
  mode: MoneyRoundingMode
): bigint {
  if (denominator === 0n) {
    throw new MoneyCalculationError('MONEY_DIVISION_BY_ZERO')
  }
  if (!isMoneyRoundingMode(mode)) {
    throw new MoneyCalculationError('MONEY_ROUNDING_INVALID')
  }

  const quotient = numerator / denominator
  const remainder = numerator % denominator

  if (remainder === 0n) return quotient

  const negative = (numerator < 0n) !== (denominator < 0n)
  const step = negative ? -1n : 1n

  switch (mode) {
    case 'TOWARD_ZERO':
      return quotient
    case 'DOWN':
      return negative ? quotient - 1n : quotient
    case 'UP':
      return negative ? quotient : quotient + 1n
    case 'HALF_UP': {
      return absolute(remainder) * 2n >= absolute(denominator)
        ? quotient + step
        : quotient
    }
    case 'HALF_EVEN': {
      const twice = absolute(remainder) * 2n
      const denominatorAbs = absolute(denominator)

      if (twice > denominatorAbs) return quotient + step
      if (twice < denominatorAbs) return quotient

      return absolute(quotient) % 2n === 0n
        ? quotient
        : quotient + step
    }
  }
}

export function multiplyRatioRounded(
  value: bigint,
  numerator: bigint,
  denominator: bigint,
  mode: MoneyRoundingMode
): bigint {
  return divideRounded(value * numerator, denominator, mode)
}

export function greatestCommonDivisor(a: bigint, b: bigint): bigint {
  let x = absolute(a)
  let y = absolute(b)

  while (y !== 0n) {
    const remainder = x % y
    x = y
    y = remainder
  }

  return x
}

export function reduceRatio(
  numerator: bigint,
  denominator: bigint
): { numerator: bigint; denominator: bigint } {
  if (denominator === 0n) {
    throw new MoneyCalculationError('MONEY_DIVISION_BY_ZERO')
  }

  const sign = denominator < 0n ? -1n : 1n
  const normalizedNumerator = numerator * sign
  const normalizedDenominator = denominator * sign
  const divisor = greatestCommonDivisor(
    normalizedNumerator,
    normalizedDenominator
  )

  return {
    numerator: normalizedNumerator / divisor,
    denominator: normalizedDenominator / divisor
  }
}
