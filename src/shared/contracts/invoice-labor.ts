import { isCurrencyCode } from './money'

/** Fees are exclusive of tax and are not part of any returnable item. */
export interface InvoiceLabor {
  readonly currencyCode: string
  readonly amountMinor: string
}
export const MAX_INVOICE_MINOR = 9223372036854775807n

/** Zero is represented by an absent optional fee. */
export function isInvoiceLabor(value: unknown): value is InvoiceLabor {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return Object.keys(row).length === 2 && Object.hasOwn(row, 'currencyCode') &&
    Object.hasOwn(row, 'amountMinor') && isCurrencyCode(row.currencyCode) &&
    typeof row.amountMinor === 'string' && /^[1-9][0-9]{0,18}$/.test(row.amountMinor) &&
    BigInt(row.amountMinor) <= MAX_INVOICE_MINOR
}
export function laborAmount(value: InvoiceLabor | undefined, currencyCode: string): bigint {
  return value?.currencyCode === currencyCode ? BigInt(value.amountMinor) : 0n
}
export function addInvoiceLabor(goodsMinor: bigint, feeMinor: bigint): bigint {
  if (goodsMinor < 0n || feeMinor < 0n || goodsMinor + feeMinor > MAX_INVOICE_MINOR)
    throw new RangeError('INVALID_INVOICE_TOTAL')
  return goodsMinor + feeMinor
}

/** Parse a currency amount exactly, including Persian/Arabic digits. */
export function parseLaborMinor(input: string, minorUnits: number): bigint | null {
  const text = input.trim().replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/٫/g, '.')
  if (!text) return 0n
  if (!Number.isInteger(minorUnits) || minorUnits < 0 || minorUnits > 9 || !/^\d{1,19}(?:\.\d{1,9})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > minorUnits) return null
  const amount = BigInt(whole) * 10n ** BigInt(minorUnits) + BigInt(fraction.padEnd(minorUnits, '0') || '0')
  return amount <= MAX_INVOICE_MINOR ? amount : null
}
