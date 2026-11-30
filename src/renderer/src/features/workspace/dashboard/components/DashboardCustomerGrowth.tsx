// src/renderer/src/features/workspace/dashboard/components/DashboardCustomerGrowth.tsx

import { useTranslation } from 'react-i18next'
import type { DashboardTrendPoint } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardBarRatio, dashboardRangeLabel, formatDashboardCount } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

export default function DashboardCustomerGrowth({ trend, language }: { readonly trend: readonly DashboardTrendPoint[]; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const max = trend.reduce((largest, point) => point.customers.status === 'READY' ? Math.max(largest, point.customers.value) : largest, 0)
  return <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
    <div><h3 className="font-semibold text-content">{t('analytics.customerGrowth')}</h3><p className="mt-1 text-xs leading-5 text-content-muted">{t('analytics.customerGrowthDescription')}</p></div>
    {trend.length === 0 || !trend.some(point => point.customers.status === 'READY') ? <p className="py-6 text-center text-sm text-content-muted">{t('states.unavailable')}</p> : <div className="space-y-3">
      {trend.map(point => <div key={point.fromDate} className="space-y-1.5"><div className="flex flex-wrap justify-between gap-2 text-xs"><span className="text-content-secondary">{dashboardRangeLabel(point.fromDate, point.toDate, language)}</span><bdi className="font-medium text-content tabular-nums">{point.customers.status === 'READY' ? formatDashboardCount(point.customers.value, language) : t(point.customers.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')}</bdi></div><div className="h-2 overflow-hidden rounded-full bg-surface-secondary" aria-hidden="true">{point.customers.status === 'READY' && <div className="h-full rounded-full bg-sky-500" style={{ width: `${dashboardBarRatio(BigInt(point.customers.value), BigInt(max)) * 100}%` }} />}</div></div>)}
    </div>}
  </section>
}
