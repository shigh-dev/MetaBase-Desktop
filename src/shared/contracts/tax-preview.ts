// src/shared/contracts/tax-preview.ts
import {
  isCurrencyMinorUnits,
  isNonNegativeScaledIntegerString
} from './money'

import {
  TAX_MECHANISMS,
  TAX_TREATMENTS,
  isTaxCategoryId
} from './tax'

import type {
  TaxCalculateRequest,
  TaxCalculateResult
} from './tax'

function object(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
}

export function isMatchingTaxPreview(
  value: unknown,
  request: TaxCalculateRequest,
  minorUnits: number
): value is TaxCalculateResult {
  if (
    !object(value) ||
    !isCurrencyMinorUnits(minorUnits) ||
    value.previewOnly !== true ||
    value.currencyCode !== request.currencyCode ||
    value.currencyMinorUnits !== minorUnits ||
    value.at !== request.at ||
    value.inputAmountMinor !== request.amountMinor ||
    !isNonNegativeScaledIntegerString(value.inputAmountMinor) ||
    !isNonNegativeScaledIntegerString(value.netAmountMinor) ||
    !isNonNegativeScaledIntegerString(value.totalTaxMinor) ||
    !isNonNegativeScaledIntegerString(value.totalWithholdingMinor) ||
    !isNonNegativeScaledIntegerString(value.payableAmountMinor) ||
    !Array.isArray(value.lines)
  ) return false

  const input = BigInt(value.inputAmountMinor)
  const net = BigInt(value.netAmountMinor)
  const tax = BigInt(value.totalTaxMinor)
  const withholding = BigInt(value.totalWithholdingMinor)
  const payable = BigInt(value.payableAmountMinor)

  if (value.status === 'NO_APPLICABLE_RULE') {
    return value.lines.length === 0 &&
      net === input &&
      payable === input &&
      tax === 0n &&
      withholding === 0n
  }

  if (
    value.status !== 'CALCULATED' ||
    value.lines.length === 0
  ) return false

  let added = 0n
  let withheld = 0n

  const keys = new Set<string>()

  for (const line of value.lines) {
    if (
      !object(line) ||
      !isTaxCategoryId(line.taxRuleId) ||
      typeof line.taxRuleCode !== 'string' ||
      !line.taxRuleCode ||
      !TAX_MECHANISMS.some(x => x === line.mechanism) ||
      !TAX_TREATMENTS.some(x => x === line.treatment) ||
      !(line.taxRateId === null || isTaxCategoryId(line.taxRateId)) ||
      !(line.rateKey === null || typeof line.rateKey === 'string') ||
      !(line.exemptionId === null || isTaxCategoryId(line.exemptionId)) ||
      typeof line.exemptPercentageBasisPoints !== 'number' ||
      !Number.isInteger(line.exemptPercentageBasisPoints) ||
      line.exemptPercentageBasisPoints < 0 ||
      line.exemptPercentageBasisPoints > 10000 ||
      (
        line.exemptionId === null &&
        line.exemptPercentageBasisPoints !== 0
      ) ||
      !isNonNegativeScaledIntegerString(line.taxableBaseMinor) ||
      !isNonNegativeScaledIntegerString(line.taxBeforeExemptionMinor) ||
      !isNonNegativeScaledIntegerString(line.taxMinor) ||
      line.inclusionMode !== (
        request.priceTaxIncluded ? 'INCLUSIVE' : 'EXCLUSIVE'
      )
    ) return false

    const amount = BigInt(line.taxMinor)

    if (amount > BigInt(line.taxBeforeExemptionMinor)) {
      return false
    }

    if (line.treatment === 'TAXABLE') {
      if (line.taxRateId === null || !line.rateKey) {
        return false
      }
    } else if (
      line.taxRateId !== null ||
      line.rateKey !== null ||
      amount !== 0n ||
      line.taxBeforeExemptionMinor !== '0'
    ) return false

    const key = `${line.taxRuleId}:${line.rateKey ?? ''}`

    if (keys.has(key)) return false

    keys.add(key)

    if (line.mechanism === 'WITHHOLDING') {
      withheld += amount
    } else {
      added += amount
    }
  }

  if (added !== tax || withheld !== withholding) {
    return false
  }

  return request.priceTaxIncluded
    ? withholding === 0n &&
      net + tax === input &&
      payable === input
    : net === input &&
      input + tax - withholding === payable
}