// src/renderer/src/features/workspace/dashboard/components/DashboardPerformance.tsx

import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DashboardMoney, DashboardTrendPoint, DashboardCurrencyAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardBarRatio, dashboardRangeLabel, formatDashboardAmount } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const SERIES = [{ key: 'sales', color: 'text-brand' }, { key: 'purchases', color: 'text-warning' }, { key: 'profit', color: 'text-info' }] as const

export default function DashboardPerformance({ trend, language }: { readonly trend: readonly DashboardTrendPoint[]; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const tableId = useId()
  const [openTables, setOpenTables] = useState<ReadonlySet<string>>(() => new Set())
  const currencies = [...new Set(trend.flatMap(point => SERIES.flatMap(series => { const metric = point[series.key]; return metric.status === 'READY' ? metric.value.map(row => row.currencyCode) : [] })))].sort()
  function find(metric: DashboardMoney, code: string): DashboardCurrencyAmount | undefined {
    if (metric.status !== 'READY') return undefined
    return metric.value.find(row => row.currencyCode === code)
  }
  return <section className="mb-panel min-w-0 space-y-3 rounded-app-lg border border-line bg-surface p-4 sm:p-4">
    <h3 className="font-semibold text-content">{t('analytics.performance')}</h3>
    <div className="flex flex-wrap gap-4 text-xs text-content-secondary">{SERIES.map(series => <span key={series.key} className="inline-flex items-center gap-2"><span className={`size-2.5 rounded-full bg-current ${series.color}`} />{t(`analytics.${series.key}`)}</span>)}</div>
    {currencies.length === 0 && <p className="py-5 text-center text-sm text-content-muted">{t(trend.some(point => SERIES.some(series => point[series.key].status === 'READY')) ? 'analytics.noData' : 'states.unavailable')}</p>}
    {currencies.map(code => {
      const minorUnits = trend.flatMap(point => SERIES.map(series => find(point[series.key], code))).find(row => row !== undefined)?.minorUnits ?? 0
      const zero = formatDashboardAmount({ currencyCode: code, minorUnits, amountMinor: '0' }, language)
      const open = openTables.has(code)
      const values = trend.flatMap(point => SERIES.map(series => BigInt(find(point[series.key], code)?.amountMinor ?? '0')))
      const max = values.reduce((largest, value) => { const abs = value < 0n ? -value : value; return abs > largest ? abs : largest }, 0n)
      const width = 640, height = 180, step = 600 / Math.max(1, trend.length - 1)
      return <div key={code} className="space-y-3 border-t border-line pt-4">
        <p className="text-xs font-medium text-content-secondary" dir="ltr">{code}</p>
        <svg role="img" aria-label={t('a11y.chart', { title: `${t('analytics.performance')} ${code}` })} viewBox={`0 0 ${width} ${height}`} className="mb-chart block h-auto w-full" style={{ direction: 'ltr' }}>
          {[18, 54, 90, 126, 162].map(y => <line key={y} x1="10" x2="630" y1={y} y2={y} stroke="currentColor" opacity={y === 90 ? .4 : .13} strokeDasharray={y === 90 ? undefined : '4 4'} />)}
          {SERIES.map(series=>{
            const points=trend.map((point,index)=>{
              const metric=point[series.key];if(metric.status!=='READY')return null
              const amount=find(metric,code),raw=BigInt(amount?.amountMinor??'0'),ratio=dashboardBarRatio(raw<0n?-raw:raw,max)
              return {x:trend.length===1?320:20+step*index,y:90-(raw<0n?-1:1)*ratio*72,point,amount}
            })
            const path=points.reduce((d,p,i)=>p?d+(i>0&&points[i-1]?' L ':' M ')+p.x+' '+p.y:d,'')
            return <g key={series.key} className={series.color}>{path&&<path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>}{points.map((p,index)=>p&&<circle key={index} cx={p.x} cy={p.y} r="3.5" fill="var(--mb-surface)" stroke="currentColor" strokeWidth="2"><title>{dashboardRangeLabel(p.point.fromDate,p.point.toDate,language)+' · '+t('analytics.'+series.key)+' · '+(p.amount?formatDashboardAmount(p.amount,language):zero)}</title></circle>)}</g>
          })}
        </svg>
        <div className="rounded-app-md border border-line p-3"><button type="button" aria-expanded={open} aria-controls={`${tableId}-${code}`} className="cursor-pointer text-xs font-medium text-content-secondary" onClick={() => setOpenTables(previous => {
          const next = new Set([...previous].filter(value => currencies.includes(value)))
          if (next.has(code)) next.delete(code)
          else next.add(code)
          return next
        })}>{t('analytics.viewTable')}</button>
          <div id={`${tableId}-${code}`} hidden={!open} className="mt-3 overflow-x-auto">{open && <table className="mb-table w-full text-start text-xs" data-density="compact"><thead><tr><th className="p-2 text-start">{t('analytics.date')}</th>{SERIES.map(series => <th key={series.key} className="p-2 text-start">{t(`analytics.${series.key}`)}</th>)}</tr></thead><tbody>{trend.map(point => <tr key={point.fromDate} className="border-t border-line"><td className="p-2 text-content-secondary">{dashboardRangeLabel(point.fromDate, point.toDate, language)}</td>{SERIES.map(series => { const metric = point[series.key], amount = find(metric, code); return <td key={series.key} className="p-2 tabular-nums"><bdi>{metric.status === 'READY' ? amount ? formatDashboardAmount(amount, language) : zero : t(metric.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')}</bdi></td> })}</tr>)}</tbody></table>}</div>
        </div>
      </div>
    })}
    {trend.some(point => SERIES.some(series => point[series.key].status !== 'READY')) && <p className="text-xs text-content-muted">{t('states.partial')}</p>}
  </section>
}
