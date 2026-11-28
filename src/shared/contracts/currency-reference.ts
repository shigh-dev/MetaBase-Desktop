// src/shared/contracts/currency-reference.ts

import { isCurrencyCode, isCurrencyMinorUnits } from './money'
import { normalizeMoneyDigits } from './money-input'
import type { CurrencyRecord } from './pricing'

export type CurrencyLanguage = 'fa' | 'ps' | 'en'

const names: Readonly<
  Record<string, Readonly<Record<CurrencyLanguage, string>>>
> = {
  AFN: {
    fa: 'افغانی',
    ps: 'افغانۍ',
    en: 'Afghan afghani'
  },
  USD: {
    fa: 'دالر آمریکا',
    ps: 'امریکايي ډالر',
    en: 'US dollar'
  },
  PKR: {
    fa: 'کلدار پاکستان',
    ps: 'پاکستانۍ کلدارې',
    en: 'Pakistani rupee'
  },
  IRR: {
    fa: 'ریال ایران',
    ps: 'ایراني ریال',
    en: 'Iranian rial'
  },
  EUR: {
    fa: 'یورو',
    ps: 'یورو',
    en: 'Euro'
  },
  AED: {
    fa: 'درهم امارات',
    ps: 'اماراتي درهم',
    en: 'UAE dirham'
  },
  SAR: {
    fa: 'ریال سعودی',
    ps: 'سعودي ریال',
    en: 'Saudi riyal'
  },
  INR: {
    fa: 'روپیه هند',
    ps: 'هندي روپۍ',
    en: 'Indian rupee'
  }
}

const aliases: Readonly<Record<string, readonly string[]>> = {
  AFN: ['افغانى', 'افغانی افغانستان', 'افغانی'],
  USD: ['دلار آمریکا', 'دالر', 'دلار', 'ډالر'],
  PKR: ['روپیه پاکستان', 'کلدار', 'کلداره', 'روپۍ'],
  IRR: ['ریال ایرانی'],
  AED: ['درهم متحده عربی']
}

export function currencyLanguage(
  language: string
): CurrencyLanguage {
  return language.startsWith('en')
    ? 'en'
    : language.startsWith('ps') ? 'ps' : 'fa'
}

export function normalizeCurrencySearch(value: string): string {
  return normalizeMoneyDigits(value.normalize('NFKC'))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function currencySearchCodes(search: string): string[] {
  const query = normalizeCurrencySearch(search)

  if (!query) return []

  return Object.entries(names)
    .filter(([code, translations]) =>
      [
        code,
        ...Object.values(translations),
        ...(aliases[code] ?? [])
      ].some((value) =>
        normalizeCurrencySearch(value).includes(query)
      )
    )
    .map(([code]) => code)
}

export function currencyDisplayName(
  currency: Pick<CurrencyRecord, 'code' | 'name' | 'nativeName'>,
  language: CurrencyLanguage
): string {
  return names[currency.code]?.[language] ??
    (
      language === 'en'
        ? currency.name
        : currency.nativeName || currency.name
    )
}

export function isCurrencyReference(
  value: unknown
): value is CurrencyRecord {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) return false

  const row = value as Partial<CurrencyRecord>

  const nullableText = (part: unknown): boolean =>
    part === null || typeof part === 'string'

  return typeof row.id === 'string' &&
    row.id.length > 0 &&
    isCurrencyCode(row.code) &&
    typeof row.name === 'string' &&
    row.name.trim().length > 0 &&
    nullableText(row.numericCode) &&
    nullableText(row.nativeName) &&
    nullableText(row.symbol) &&
    nullableText(row.narrowSymbol) &&
    nullableText(row.description) &&
    isCurrencyMinorUnits(row.minorUnits) &&
    ['ACTIVE', 'INACTIVE', 'HISTORICAL'].some(
      (status) => status === row.status
    ) &&
    typeof row.isIso4217 === 'boolean' &&
    typeof row.isCustom === 'boolean' &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0
}