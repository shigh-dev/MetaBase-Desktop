// src/renderer/src/features/workspace/dashboard/components/DashboardPerformance.tsx
import { useId, useState } from 'react'
import { Activity, ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardMoney, DashboardTrendPoint, DashboardCurrencyAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import { UiIconButton } from '@renderer/components/ui/UiButton'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import { dashboardBarRatio, dashboardRangeLabel, formatDashboardAmount, formatDashboardShortDate, dashboardLocale } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const SERIES = [
  { key: 'sales', color: 'text-brand', dash: undefined },
  { key: 'purchases', color: 'text-warning', dash: '7 4' },
  { key: 'profit', color: 'text-info', dash: '2 4' }
] as const

const WIDTH = 720
const HEIGHT = 204
const LEFT = 104
const RIGHT = 704
const TOP = 12
const BOTTOM = 165

function find(metric: DashboardMoney, code: string): DashboardCurrencyAmount | undefined {
  return metric.status === 'READY' ? metric.value.find(row => row.currencyCode === code) : undefined
}

export default function DashboardPerformance({ trend, language }: { readonly trend: readonly DashboardTrendPoint[]; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const tableId = useId()
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null)
  const [openTables, setOpenTables] = useState<ReadonlySet<string>>(() => new Set())
  const currencies = [...new Set(trend.flatMap(point => SERIES.flatMap(series => {
    const metric = point[series.key]
    return metric.status === 'READY' ? metric.value.map(row => row.currencyCode) : []
  })))].sort()
  const activeCurrency = selectedCurrency !== null && currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0]
  const allDenied = trend.length > 0 && trend.every(point => SERIES.every(series => point[series.key].status === 'DENIED'))
  const anyReady = trend.some(point => SERIES.some(series => point[series.key].status === 'READY'))
  const partial = trend.some(point => SERIES.some(series => point[series.key].status !== 'READY'))

  return (
    <UiPanel className="min-w-0 space-y-3">
      <header className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Activity size={19} className="shrink-0 text-brand" aria-hidden="true" />
          <h3 className="min-w-0 break-words text-sm font-semibold text-content">{t('analytics.performance')}</h3>
        </div>
        <div className="ms-auto flex min-w-0 flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-content-secondary">
          {SERIES.map(series => (
            <span key={series.key} className="inline-flex items-center gap-1.5">
              <svg viewBox="0 0 18 8" className={`h-2 w-[18px] ${series.color}`} aria-hidden="true">
                <line x1="0" y1="4" x2="18" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={series.dash} />
              </svg>
              {t(`analytics.${series.key}`)}
            </span>
          ))}
        </div>
      </header>
      {currencies.length === 0 && (
        <p className="rounded-app-md bg-surface-secondary px-3 py-4 text-center text-xs text-content-muted">{t(allDenied ? 'states.deniedTitle' : anyReady || trend.length === 0 ? 'analytics.noData' : 'states.unavailable')}</p>
      )}
      {currencies.filter(code => code === activeCurrency).map(code => {
        const minorUnits = trend.flatMap(point => SERIES.map(series => find(point[series.key], code))).find(row => row !== undefined)?.minorUnits ?? 0
        const amountLabel = (amount: bigint): string => formatDashboardAmount({ currencyCode: code, minorUnits, amountMinor: amount.toString() }, language)
        const zero = amountLabel(0n)
        const axisLabel = (amount: bigint): string => {
          const full = amountLabel(amount).slice(0, -(code.length + 1))
          const whole = amount / (10n ** BigInt(minorUnits))
          if (full.length <= 11 || (whole > -1000n && whole < 1000n)) return full
          return new Intl.NumberFormat(dashboardLocale(language), { notation: 'compact', maximumFractionDigits: 1 }).format(whole)
        }
        const open = openTables.has(code)
        const id = `${tableId}-${code}`
        const values: bigint[] = []
        for (const point of trend) {
          for (const series of SERIES) {
            if (point[series.key].status === 'READY') values.push(BigInt(find(point[series.key], code)?.amountMinor ?? '0'))
          }
        }
        const min = values.reduce((lowest, value) => value < lowest ? value : lowest, 0n)
        const max = values.reduce((highest, value) => value > highest ? value : highest, 0n)
        const span = max - min
        const x = (index: number): number => trend.length === 1 ? (LEFT + RIGHT) / 2 : LEFT + (RIGHT - LEFT) * index / Math.max(1, trend.length - 1)
        const y = (amount: bigint): number => span === 0n ? (TOP + BOTTOM) / 2 : BOTTOM - (BOTTOM - TOP) * dashboardBarRatio(amount - min, span)
        const ticks: bigint[] = []
        for (const value of new Set([0n, max, min, max / 2n, min / 2n])) {
          if (ticks.every(tick => Math.abs(y(value) - y(tick)) >= 16)) ticks.push(value)
        }
        ticks.sort((a, b) => a < b ? -1 : a > b ? 1 : 0)
        const labelIndexes = new Set(trend.length <= 4 ? trend.map((_, index) => index) : [0, Math.floor((trend.length - 1) / 2), trend.length - 1])
        return (
          <div key={code} className="min-w-0 space-y-2 border-t border-line pt-2.5">
            <div className="flex min-w-0 items-center justify-between gap-2">
              {currencies.length > 1 ? (
                <label className="inline-flex items-center gap-1.5">
                  <span className="sr-only">{t('analytics.currency')}</span>
                  <select value={code} onChange={event => setSelectedCurrency(event.target.value)} className="min-h-8 rounded-app-md border border-line bg-field px-2 text-xs font-medium text-content" dir="ltr">
                    {currencies.map(currency => <option key={currency} value={currency}>{currency}</option>)}
                  </select>
                </label>
              ) : <bdi className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-[11px] font-semibold text-content-secondary">{code}</bdi>}
              <UiIconButton variant="ghost" label={t(open ? 'analytics.hideTable' : 'analytics.viewTable')} aria-expanded={open} aria-controls={id} icon={<ClipboardList size={17} />} onClick={() => setOpenTables(previous => {
                const next = new Set([...previous].filter(value => currencies.includes(value)))
                if (next.has(code)) next.delete(code)
                else next.add(code)
                return next
              })} />
            </div>
            <div className="min-w-0 overflow-x-auto">
              <svg role="img" aria-label={t('a11y.chart', { title: `${t('analytics.performance')} ${code}` })} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto max-h-[230px] w-full min-w-[540px] text-content-muted" style={{ direction: 'ltr' }}>
                {ticks.map(value => (
                  <g key={value.toString()}>
                    <line x1={LEFT} x2={RIGHT} y1={y(value)} y2={y(value)} stroke="currentColor" opacity={value === 0n ? 0.45 : 0.17} strokeDasharray={value === 0n ? undefined : '4 4'} />
                    <text x={LEFT - 7} y={y(value)} dy="0.32em" fontSize="10" textAnchor="end" fill="currentColor" direction="ltr">
                      {axisLabel(value)}<title>{amountLabel(value)}</title>
                    </text>
                  </g>
                ))}
                {trend.map((point, index) => labelIndexes.has(index) && (
                  <text key={point.fromDate} x={x(index)} y={BOTTOM + 22} textAnchor={trend.length === 1 ? 'middle' : index === 0 ? 'start' : index === trend.length - 1 ? 'end' : 'middle'} fontSize="11" fill="currentColor">
                    {formatDashboardShortDate(point.fromDate, language)}
                  </text>
                ))}
                {SERIES.map(series => {
                  const points = trend.map((point, index) => {
                    const metric = point[series.key]
                    if (metric.status !== 'READY') return null
                    const amount = BigInt(find(metric, code)?.amountMinor ?? '0')
                    return { x: x(index), y: y(amount), point, amount }
                  })
                  const path = points.reduce((d, p, i) => p ? d + (i > 0 && points[i - 1] ? ' L ' : ' M ') + p.x + ' ' + p.y : d, '')
                  return (
                    <g key={series.key} className={series.color}>
                      {path && <path d={path} fill="none" stroke="currentColor" strokeWidth="2.3" strokeDasharray={series.dash} strokeLinejoin="round" strokeLinecap="round" />}
                      {points.map((p, index) => p && <circle key={index} cx={p.x} cy={p.y} r="3.2" fill="var(--mb-surface)" stroke="currentColor" strokeWidth="1.8"><title>{dashboardRangeLabel(p.point.fromDate, p.point.toDate, language)} · {t(`analytics.${series.key}`)} · {amountLabel(p.amount)}</title></circle>)}
                    </g>
                  )
                })}
              </svg>
            </div>
            <div id={id} hidden={!open}>
              {open && (
                <div className="mb-table-scroll">
                  <table className="mb-table w-full text-start text-xs" data-density="compact">
                    <thead><tr><th scope="col">{t('analytics.date')}</th>{SERIES.map(series => <th scope="col" key={series.key}>{t(`analytics.${series.key}`)}</th>)}</tr></thead>
                    <tbody>{trend.map(point => (
                      <tr key={point.fromDate}>
                        <th scope="row" className="font-normal text-content-secondary">{dashboardRangeLabel(point.fromDate, point.toDate, language)}</th>
                        {SERIES.map(series => {
                          const metric = point[series.key]
                          const amount = find(metric, code)
                          return <td key={series.key} className="tabular-nums"><bdi>{metric.status === 'READY' ? amount ? formatDashboardAmount(amount, language) : zero : t(metric.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')}</bdi></td>
                        })}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      })}
      {partial && <p role="status" className="text-xs text-content-muted">{t('states.partial')}</p>}
    </UiPanel>
  )
}
