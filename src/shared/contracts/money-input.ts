// src/shared/contracts/money-input.ts

import {
  isMoneyScale,
  isPlainDecimalString,
  isScaledIntegerString
} from './money'

export function normalizeMoneyDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const point = digit.charCodeAt(0)
    return String(point >= 0x06f0 ? point - 0x06f0 : point - 0x0660)
  })
}

export function parseLocalizedMoney(
  value: string,
  scale: number,
  allowNegative = false
): string | null {
  if (typeof value !== 'string' || value.length > 48 || !isMoneyScale(scale)) return null

  const text = normalizeMoneyDigits(value.trim()).replace(/٫/g, '.')

  if (!isPlainDecimalString(text)) return null

  const negative = text.startsWith('-')

  if (negative && !allowNegative) return null

  const [whole, fraction = ''] =
    (negative ? text.slice(1) : text).split('.')

  if (fraction.length > scale) return null

  const absolute =
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')

  const result = (negative ? -absolute : absolute).toString()

  return isScaledIntegerString(result) ? result : null
}

export function formatExactMoney(
  value: string,
  scale: number,
  minimumFractionDigits = 0
): string | null {
  if (
    !isScaledIntegerString(value) ||
    !isMoneyScale(scale) ||
    !Number.isInteger(minimumFractionDigits) ||
    minimumFractionDigits < 0 ||
    minimumFractionDigits > scale
  ) return null

  const negative = value.startsWith('-')

  const digits = (
    negative ? value.slice(1) : value
  ).padStart(scale + 1, '0')

  const sign = negative ? '-' : ''

  if (scale === 0) return sign + digits

  const fraction = digits
    .slice(-scale)
    .replace(/0+$/, '')
    .padEnd(minimumFractionDigits, '0')

  return sign + digits.slice(0, -scale) +
    (fraction ? `.${fraction}` : '')
}