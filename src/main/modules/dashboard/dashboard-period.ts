// src/main/modules/dashboard/dashboard-period.ts

import { isDashboardDate, isDashboardPeriodSelection } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardPeriodSelection, DashboardResolvedPeriod, DashboardComparisonWindow } from '../../../shared/contracts/dashboard/dashboard'

const DAY_MS = 86_400_000

export class DashboardPeriodError extends Error {
  constructor(readonly reason: 'INVALID_PERIOD' | 'INVALID_TIME_ZONE') {
    super(reason)
    this.name = 'DashboardPeriodError'
  }
}

function makeFormatter(timeZone: string): Intl.DateTimeFormat {
  if (typeof timeZone !== 'string' || timeZone.length === 0 || timeZone.length > 128) {
    throw new DashboardPeriodError('INVALID_TIME_ZONE')
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone, calendar: 'gregory', numberingSystem: 'latn',
      year: 'numeric', month: '2-digit', day: '2-digit'
    })
  } catch {
    throw new DashboardPeriodError('INVALID_TIME_ZONE')
  }
}

function localDate(formatter: Intl.DateTimeFormat, instant: number): string {
  const parts = formatter.formatToParts(new Date(instant))
  const year = parts.find(part => part.type === 'year')?.value
  const month = parts.find(part => part.type === 'month')?.value
  const day = parts.find(part => part.type === 'day')?.value
  if (!year || !month || !day) throw new DashboardPeriodError('INVALID_TIME_ZONE')
  return `${year.padStart(4, '0')}-${month}-${day}`
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)
}

function dayBoundary(formatter: Intl.DateTimeFormat, date: string): number {
  const anchor = Date.parse(date)
  let low = anchor - 2 * DAY_MS
  let high = anchor + 2 * DAY_MS

  if (localDate(formatter, low) >= date || localDate(formatter, high) < date) {
    throw new DashboardPeriodError('INVALID_TIME_ZONE')
  }

  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2)
    if (localDate(formatter, middle) < date) low = middle
    else high = middle
  }
  return high
}

export function resolveDashboardPeriod(
  selection: DashboardPeriodSelection,
  timeZone: string,
  now: Date = new Date()
): DashboardResolvedPeriod {
  if (!isDashboardPeriodSelection(selection) || !Number.isFinite(now.getTime())) {
    throw new DashboardPeriodError('INVALID_PERIOD')
  }

  const formatter = makeFormatter(timeZone)
  const today = localDate(formatter, now.getTime())
  if (!isDashboardDate(today)) throw new DashboardPeriodError('INVALID_PERIOD')

  let fromDate = today
  let toDate = today

  switch (selection.kind) {
    case 'TODAY':
      break
    case 'YESTERDAY':
      fromDate = toDate = shiftDate(today, -1)
      break
    case 'LAST_7_DAYS':
      fromDate = shiftDate(today, -6)
      break
    case 'THIS_WEEK':
      fromDate = shiftDate(today, -((new Date(today).getUTCDay() + 1) % 7))
      break
    case 'THIS_MONTH':
      fromDate = `${today.slice(0, 7)}-01`
      break
    case 'THIS_YEAR':
      fromDate = `${today.slice(0, 4)}-01-01`
      break
    case 'CUSTOM':
      fromDate = selection.fromDate
      toDate = selection.toDate
      break
  }

  if (!isDashboardDate(fromDate) || !isDashboardDate(toDate)) {
    throw new DashboardPeriodError('INVALID_PERIOD')
  }

  const from = dayBoundary(formatter, fromDate)
  const end = dayBoundary(formatter, shiftDate(toDate, 1))
  if (localDate(formatter, from) !== fromDate ||
    localDate(formatter, end - 1) !== toDate || end <= from) {
    throw new DashboardPeriodError('INVALID_PERIOD')
  }

  return {
    kind: selection.kind,
    calendar: 'GREGORIAN',
    timeZone: formatter.resolvedOptions().timeZone,
    fromDate, toDate,
    fromInclusive: new Date(from).toISOString(),
    toExclusive: new Date(end).toISOString()
  }
}

export function resolveDashboardComparisonWindow(
  period: DashboardResolvedPeriod, now: Date
): DashboardComparisonWindow | null {
  const start = Date.parse(period.fromInclusive)
  const end = Date.parse(period.toExclusive)
  const cutoff = Math.min(end, now.getTime() + 1)
  if (!Number.isFinite(cutoff) || cutoff <= start) return null

  const formatter = makeFormatter(period.timeZone)
  const lastDate = localDate(formatter, cutoff - 1)
  const days = (Date.parse(lastDate) - Date.parse(period.fromDate)) / DAY_MS + 1
  if (!Number.isInteger(days) || days < 1 || days > 366) return null
  const previousFromDate = shiftDate(period.fromDate, -days)
  const previousToDate = shiftDate(period.fromDate, -1)
  if (!isDashboardDate(previousFromDate) || !isDashboardDate(previousToDate)) return null

  const currentLastStart = dayBoundary(formatter, lastDate)
  const currentLastEnd = dayBoundary(formatter, shiftDate(lastDate, 1))
  const previousStart = dayBoundary(formatter, previousFromDate)
  const previousLastStart = dayBoundary(formatter, previousToDate)
  const previousLastEnd = dayBoundary(formatter, period.fromDate)
  if (localDate(formatter, previousStart) !== previousFromDate ||
      localDate(formatter, previousLastStart) !== previousToDate) return null
  const partialDay = cutoff < currentLastEnd
  const previousEnd = partialDay ? previousLastStart + cutoff - currentLastStart : previousLastEnd
  if (previousEnd > previousLastEnd || previousEnd <= previousStart) return null

  return {
    previousFromDate, previousToDate,
    previousFromInclusive: new Date(previousStart).toISOString(),
    previousToExclusive: new Date(previousEnd).toISOString(),
    currentToExclusive: new Date(cutoff).toISOString(),
    partialDay
  }
}
