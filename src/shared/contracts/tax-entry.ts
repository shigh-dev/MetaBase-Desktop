// src/shared/contracts/tax-entry.ts
import { isCreateTaxCategoryRequest } from './tax'
import type { TaxCategoryValues } from './tax'
import {
  isNonNegativeScaledIntegerString,
  isPositiveScaledIntegerString
} from './money'
import {
  parseLocalizedMoney,
  formatExactMoney
} from './money-input'

export const REGISTER_TAX_CATEGORY = 'tax.categories.register'

export interface RegisterTaxCategoryRequest {
  readonly name: string
  readonly description: string | null
  readonly isDefault: boolean
}

export function taxCategoryValues(
  request: RegisterTaxCategoryRequest,
  code: string
): TaxCategoryValues {
  return {
    ...request,
    code,
    classificationCode: null,
    classificationSystem: null,
    sortOrder: 0
  }
}

export function isRegisterTaxCategoryRequest(
  value: unknown
): value is RegisterTaxCategoryRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Record<string, unknown>

  if (
    Object.keys(row).length !== 3 ||
    !['name', 'description', 'isDefault'].every(key => Object.hasOwn(row, key))
  ) return false

  if (
    typeof row.name !== 'string' ||
    /[\u0000-\u001f\u007f-\u009f]/.test(row.name)
  ) return false

  if (
    typeof row.description === 'string' &&
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(row.description)
  ) return false

  return isCreateTaxCategoryRequest(
    taxCategoryValues(
      row as unknown as RegisterTaxCategoryRequest,
      'TXC-000001'
    )
  )
}

export function nextTaxCategoryCode(codes: Iterable<string>): string | null {
  let max = 0n

  for (const code of codes) {
    if (!/^TXC-[0-9]{1,36}$/.test(code)) continue
    const n = BigInt(code.slice(4))
    if (n > max) max = n
  }

  const code = `TXC-${(max + 1n).toString().padStart(6, '0')}`
  return code.length <= 40 ? code : null
}

export function percentageToRatio(
  text: string
): { rateNumerator: string; rateDenominator: string } | null {
  const value = parseLocalizedMoney(text, 6)

  if (value === null || BigInt(value) > 100_000_000n) return null

  let a = BigInt(value), b = 100_000_000n
  let x = a, y = b

  while (y !== 0n) {
    const remainder = x % y
    x = y
    y = remainder
  }

  a /= x
  b /= x

  return {
    rateNumerator: a.toString(),
    rateDenominator: b.toString()
  }
}

export function ratioToPercentage(
  numerator: string | null,
  denominator: string | null
): string | null {
  if (
    !isNonNegativeScaledIntegerString(numerator) ||
    !isPositiveScaledIntegerString(denominator)
  ) return null

  const scaled = BigInt(numerator) * 100_000_000n
  const divisor = BigInt(denominator)

  if (scaled % divisor !== 0n) return null

  return formatExactMoney((scaled / divisor).toString(), 6)
}