// src/renderer/src/features/workspace/dashboard/lib/dashboard-formatters.ts

import type { DashboardCurrencyAmount } from '../../../../../../shared/contracts/dashboard/dashboard'

export type DashboardLanguage = 'fa' | 'ps' | 'en'

export function dashboardLocale(language: DashboardLanguage): string {
  return language === 'fa' ? 'fa-AF' : language === 'ps' ? 'ps-AF' : 'en-US'
}

export function formatDashboardCount(value: number | bigint, language: DashboardLanguage): string {
  return new Intl.NumberFormat(dashboardLocale(language), { maximumFractionDigits: 0 }).format(value)
}

export function formatDashboardAmount(value: DashboardCurrencyAmount, language: DashboardLanguage): string {
  const amount = BigInt(value.amountMinor)
  const negative = amount < 0n
  const abs = negative ? -amount : amount
  const divisor = 10n ** BigInt(value.minorUnits)
  const whole = abs / divisor
  const remainder = abs % divisor
  const locale = dashboardLocale(language)
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole)
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.'
  const fraction = value.minorUnits > 0 ? new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: value.minorUnits, maximumFractionDigits: 0 }).format(remainder) : ''
  const sign = negative ? '−' : ''
  return `${sign}${integer}${fraction ? decimal + fraction : ''} ${value.currencyCode}`
}

export function formatDashboardDate(value: string, language: DashboardLanguage, timeZone = 'UTC', withTime = false): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(dashboardLocale(language), { calendar: 'gregory', timeZone: value.length === 10 ? 'UTC' : timeZone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' as const } : {}) }).format(date)
}

export function dashboardRangeLabel(from: string, to: string, language: DashboardLanguage): string {
  return from === to ? formatDashboardDate(from, language) : `${formatDashboardDate(from, language)} – ${formatDashboardDate(to, language)}`
}

export function dashboardBarRatio(value: bigint, max: bigint): number {
  if (max <= 0n || value <= 0n) return 0
  return Number((value > max ? max : value) * 10000n / max) / 10000
}

export function dashboardChangeBasisPoints(current: bigint, previous: bigint): bigint | null {
  if (previous <= 0n) return null
  const delta = (current - previous) * 10000n
  const magnitude = delta < 0n ? -delta : delta
  const rounded = (magnitude * 2n + previous) / (2n * previous)
  return delta < 0n ? -rounded : rounded
}

export function formatDashboardChange(basisPoints: bigint, language: DashboardLanguage): string {
  const locale = dashboardLocale(language)
  const magnitude = basisPoints < 0n ? -basisPoints : basisPoints
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(magnitude / 100n)
  const remainder = magnitude % 100n
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.'
  const fraction = new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 2, maximumFractionDigits: 0 }).format(remainder)
  const numeric = remainder === 0n ? integer : `${integer}${decimal}${fraction}`
  const signDisplay = basisPoints === 0n ? 'never' : 'always'
  const parts = new Intl.NumberFormat(locale, { style: 'percent', signDisplay }).formatToParts(basisPoints < 0n ? -1 : 1)
  return parts.map(part => part.type === 'integer' ? numeric : part.value).join('')
}

/** Localized compact display; all calculations and full date formatting remain unchanged. */
export function formatDashboardTime(value: string, language: DashboardLanguage, timeZone: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(dashboardLocale(language), { calendar: 'gregory', timeZone, timeStyle: 'short' }).format(date)
}

export function formatDashboardShortDate(value: string, language: DashboardLanguage, timeZone = 'UTC', withTime = false): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(dashboardLocale(language), {
    calendar: 'gregory',
    timeZone: value.length === 10 ? 'UTC' : timeZone,
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric' as const, minute: '2-digit' as const } : {})
  }).format(date)
}
