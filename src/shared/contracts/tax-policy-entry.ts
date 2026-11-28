// src/shared/contracts/tax-policy-entry.ts
import {
  isCreateTaxRuleRequest,
  isCreateTaxExemptionRequest
} from './tax'

import type {
  TaxRuleValues,
  TaxExemptionValues
} from './tax'

import {
  parseLocalizedMoney,
  formatExactMoney
} from './money-input'

export const REGISTER_TAX_RULE = 'tax.rules.register'
export const REGISTER_TAX_EXEMPTION = 'tax.exemptions.register'

export type RegisterTaxRuleRequest = Omit<TaxRuleValues, 'code'>
export type RegisterTaxExemptionRequest = Omit<TaxExemptionValues, 'code'>

function withoutCode(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !Object.hasOwn(value, 'code')
}

export function isRegisterTaxRuleRequest(
  value: unknown
): value is RegisterTaxRuleRequest {
  return withoutCode(value) &&
    isCreateTaxRuleRequest({ ...value, code: 'TXR-000001' })
}

export function isRegisterTaxExemptionRequest(
  value: unknown
): value is RegisterTaxExemptionRequest {
  return withoutCode(value) &&
    isCreateTaxExemptionRequest({ ...value, code: 'TXE-000001' })
}

export function nextTaxPolicyCode(
  prefix: 'TXR' | 'TXE',
  codes: Iterable<string>
): string | null {
  let max = 0n

  for (const code of codes) {
    if (
      !code.startsWith(`${prefix}-`) ||
      !/^[0-9]{1,36}$/.test(code.slice(4))
    ) continue

    const n = BigInt(code.slice(4))

    if (n > max) max = n
  }

  const result = `${prefix}-${(max + 1n).toString().padStart(6, '0')}`

  return result.length <= 40 ? result : null
}

export function exemptionPercentToBasisPoints(
  value: string
): number | null {
  const scaled = parseLocalizedMoney(value, 2)

  if (
    scaled === null ||
    BigInt(scaled) < 1n ||
    BigInt(scaled) > 9999n
  ) return null

  return Number(scaled)
}

export function exemptionBasisPointsToPercent(
  value: number | null
): string | null {
  return value !== null &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 9999
      ? formatExactMoney(String(value), 2)
      : null
}