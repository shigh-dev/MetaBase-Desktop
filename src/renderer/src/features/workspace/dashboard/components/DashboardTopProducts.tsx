// src/renderer/src/features/workspace/dashboard/components/DashboardTopProducts.tsx

import { useTranslation } from 'react-i18next'
import type { DashboardMetric, DashboardRankedAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardBarRatio, formatDashboardAmount } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

export function DashboardRankedAmounts({ title, description, metric, language }: { readonly title: string; readonly description: string; readonly metric: DashboardMetric<readonly DashboardRankedAmount[]>; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const rows = metric.status === 'READY' ? metric.value : []
  const codes = [...new Set(rows.map(row => row.currencyCode))]
  return <section className="mb-panel min-w-0 space-y-3 rounded-app-lg border border-line bg-surface p-4 sm:p-4">
    <div><h3 className="font-semibold text-content">{title}</h3><p className="mt-1 text-xs leading-5 text-content-muted">{description}</p></div>
    {metric.status !== 'READY' || rows.length === 0 ? <p className="py-4 text-center text-sm text-content-muted">{t(metric.status === 'DENIED' ? 'states.deniedTitle' : metric.status === 'UNAVAILABLE' ? 'states.unavailable' : 'analytics.noData')}</p> : codes.map(code => {
      const group = rows.filter(row => row.currencyCode === code)
      const max = group.reduce((largest, row) => BigInt(row.amountMinor) > largest ? BigInt(row.amountMinor) : largest, 0n)
      return <div key={code} className="space-y-2 border-t border-line pt-3"><p className="text-xs font-medium text-content-muted" dir="ltr">{code}</p>
        {group.map(row => <div key={row.id} className="space-y-1.5"><div className="flex flex-wrap justify-between gap-2 text-xs"><span className="min-w-0 break-words font-medium text-content">{row.name}</span><bdi className="text-content-secondary tabular-nums">{formatDashboardAmount(row, language)}</bdi></div><div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary" aria-hidden="true"><div className="h-full rounded-full bg-brand" style={{ width: `${dashboardBarRatio(BigInt(row.amountMinor), max) * 100}%` }} /></div></div>)}
      </div>
    })}
  </section>
}

export default function DashboardTopProducts({ metric, language }: { readonly metric: DashboardMetric<readonly DashboardRankedAmount[]>; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  return <DashboardRankedAmounts title={t('analytics.topProducts')} description={t('analytics.topProductsDescription')} metric={metric} language={language} />
}
