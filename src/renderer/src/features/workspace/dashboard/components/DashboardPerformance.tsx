// src/renderer/src/features/workspace/dashboard/components/DashboardPerformance.tsx

import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DashboardMoney, DashboardTrendPoint, DashboardCurrencyAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardBarRatio, dashboardRangeLabel, formatDashboardAmount } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const SERIES = [{ key: 'sales', color: 'text-emerald-500' }, { key: 'purchases', color: 'text-sky-500' }, { key: 'profit', color: 'text-violet-500' }] as const

export default function DashboardPerformance({ trend, language }: { readonly trend: readonly DashboardTrendPoint[]; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const tableId = useId()
  const [openTables, setOpenTables] = useState<ReadonlySet<string>>(() => new Set())
  const currencies = [...new Set(trend.flatMap(point => SERIES.flatMap(series => { const metric = point[series.key]; return metric.status === 'READY' ? metric.value.map(row => row.currencyCode) : [] })))].sort()
  function find(metric: DashboardMoney, code: string): DashboardCurrencyAmount | undefined {
    if (metric.status !== 'READY') return undefined
    return metric.value.find(row => row.currencyCode === code)
  }
  return <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
    <h3 className="font-semibold text-content">{t('analytics.performance')}</h3>
    <div className="flex flex-wrap gap-4 text-xs text-content-secondary">{SERIES.map(series => <span key={series.key} className="inline-flex items-center gap-2"><span className={`size-2.5 rounded-full bg-current ${series.color}`} />{t(`analytics.${series.key}`)}</span>)}</div>
    {currencies.length === 0 && <p className="py-8 text-center text-sm text-content-muted">{t(trend.some(point => SERIES.some(series => point[series.key].status === 'READY')) ? 'analytics.noData' : 'states.unavailable')}</p>}
    {currencies.map(code => {
      const minorUnits = trend.flatMap(point => SERIES.map(series => find(point[series.key], code))).find(row => row !== undefined)?.minorUnits ?? 0
      const zero = formatDashboardAmount({ currencyCode: code, minorUnits, amountMinor: '0' }, language)
      const open = openTables.has(code)
      const values = trend.flatMap(point => SERIES.map(series => BigInt(find(point[series.key], code)?.amountMinor ?? '0')))
      const max = values.reduce((largest, value) => { const abs = value < 0n ? -value : value; return abs > largest ? abs : largest }, 0n)
      const width = 640, height = 180, step = 600 / Math.max(1, trend.length), bar = Math.min(20, step / 4)
      return <div key={code} className="space-y-3 border-t border-line pt-4">
        <p className="text-xs font-medium text-content-secondary" dir="ltr">{code}</p>
        <svg role="img" aria-label={t('a11y.chart', { title: `${t('analytics.performance')} ${code}` })} viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" style={{ direction: 'ltr' }}>
          {[18, 54, 90, 126, 162].map(y => <line key={y} x1="10" x2="630" y1={y} y2={y} stroke="currentColor" opacity={y === 90 ? .4 : .13} strokeDasharray={y === 90 ? undefined : '4 4'} />)}
          {trend.flatMap((point, index) => SERIES.map((series, seriesIndex) => {
            const metric = point[series.key]
            if (metric.status !== 'READY') return null
            const amount = find(metric, code)
            const raw = BigInt(amount?.amountMinor ?? '0')
            const h = dashboardBarRatio(raw < 0n ? -raw : raw, max) * 72
            return <rect key={`${point.fromDate}:${series.key}`} x={20 + step * index + step / 2 - bar * 1.5 + seriesIndex * bar} y={raw < 0n ? 90 : 90 - h} width={Math.max(2, bar - 2)} height={h} rx="2" fill="currentColor" className={series.color}><title>{`${dashboardRangeLabel(point.fromDate, point.toDate, language)} · ${t(`analytics.${series.key}`)} · ${amount ? formatDashboardAmount(amount, language) : zero}`}</title></rect>
          }))}
        </svg>
        <div className="rounded-xl border border-line p-3"><button type="button" aria-expanded={open} aria-controls={`${tableId}-${code}`} className="cursor-pointer text-xs font-medium text-content-secondary" onClick={() => setOpenTables(previous => {
          const next = new Set([...previous].filter(value => currencies.includes(value)))
          if (next.has(code)) next.delete(code)
          else next.add(code)
          return next
        })}>{t('analytics.viewTable')}</button>
          <div id={`${tableId}-${code}`} hidden={!open} className="mt-3 overflow-x-auto">{open && <table className="w-full text-start text-xs"><thead><tr><th className="p-2 text-start">{t('analytics.date')}</th>{SERIES.map(series => <th key={series.key} className="p-2 text-start">{t(`analytics.${series.key}`)}</th>)}</tr></thead><tbody>{trend.map(point => <tr key={point.fromDate} className="border-t border-line"><td className="p-2 text-content-secondary">{dashboardRangeLabel(point.fromDate, point.toDate, language)}</td>{SERIES.map(series => { const metric = point[series.key], amount = find(metric, code); return <td key={series.key} className="p-2 tabular-nums"><bdi>{metric.status === 'READY' ? amount ? formatDashboardAmount(amount, language) : zero : t(metric.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')}</bdi></td> })}</tr>)}</tbody></table>}</div>
        </div>
      </div>
    })}
    {trend.some(point => SERIES.some(series => point[series.key].status !== 'READY')) && <p className="text-xs text-content-muted">{t('states.partial')}</p>}
  </section>
}
