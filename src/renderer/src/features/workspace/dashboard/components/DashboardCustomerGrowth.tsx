// src/renderer/src/features/workspace/dashboard/components/DashboardCustomerGrowth.tsx
import { Info, UsersRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardTrendPoint } from '../../../../../../shared/contracts/dashboard/dashboard'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import { dashboardBarRatio, dashboardRangeLabel, formatDashboardCount, formatDashboardShortDate } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

export default function DashboardCustomerGrowth({ trend, language }: { readonly trend: readonly DashboardTrendPoint[]; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const ready = trend.some(point => point.customers.status === 'READY')
  const allDenied = trend.length > 0 && trend.every(point => point.customers.status === 'DENIED')
  const max = trend.reduce((largest, point) => point.customers.status === 'READY' ? Math.max(largest, point.customers.value) : largest, 0)
  const title = t('analytics.customerGrowth')
  return (
    <UiPanel aria-label={title} className="min-w-0 space-y-3">
      <header className="flex min-w-0 items-center gap-2">
        <UsersRound size={19} className="shrink-0 text-brand" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 break-words text-sm font-semibold text-content">{title}</h3>
        <details className="group relative shrink-0">
          <summary aria-label={t('a11y.metricInfo', { name: title })} className="grid size-7 cursor-pointer list-none place-items-center rounded-app-sm text-content-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden"><Info size={15} aria-hidden="true" /></summary>
          <p className="absolute end-0 z-30 mt-1 hidden group-open:block w-56 max-w-[78vw] rounded-app-md border border-line bg-surface p-3 text-xs leading-5 text-content-secondary shadow-app-md">{t('analytics.customerGrowthDescription')}</p>
        </details>
      </header>
      {!ready ? (
        <p className="rounded-app-md bg-surface-secondary px-3 py-4 text-center text-xs text-content-muted">{t(allDenied ? 'states.deniedTitle' : trend.length === 0 ? 'analytics.noData' : 'states.unavailable')}</p>
      ) : (
        <div className="relative min-w-0 overflow-x-auto">
          <ol className="flex min-w-max items-end gap-2 py-1" dir={language === 'en' ? 'ltr' : 'rtl'}>
            {trend.map(point => {
              const metric = point.customers
              const value = metric.status === 'READY' ? formatDashboardCount(metric.value, language) : t(metric.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')
              const ratio = metric.status === 'READY' ? dashboardBarRatio(BigInt(metric.value), BigInt(max)) : 0
              const range = dashboardRangeLabel(point.fromDate, point.toDate, language)
              return (
                <li key={point.fromDate} title={`${range} · ${value}`} className="relative flex min-w-14 flex-1 flex-col items-center gap-1.5 text-center">
                  <bdi className="text-xs font-semibold text-content tabular-nums" aria-hidden={metric.status !== 'READY' ? true : undefined}>{metric.status === 'READY' ? value : '—'}</bdi>
                  {metric.status !== 'READY' && <span className="sr-only">{value}</span>}
                  <div className="flex h-20 w-full max-w-10 flex-col justify-end overflow-hidden rounded-app-sm bg-surface-secondary" aria-hidden="true">
                    {metric.status === 'READY' && <div className="w-full rounded-t-app-sm bg-brand" style={{ height: `${ratio * 100}%` }} />}
                  </div>
                  <span aria-hidden="true" className="text-[10px] text-content-muted">{formatDashboardShortDate(point.fromDate, language)}</span>
                  <span className="sr-only">{range}</span>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </UiPanel>
  )
}
