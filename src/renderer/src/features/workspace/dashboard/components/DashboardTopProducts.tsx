// src/renderer/src/features/workspace/dashboard/components/DashboardTopProducts.tsx
import { Info, Package, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardMetric, DashboardRankedAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import { dashboardBarRatio, formatDashboardAmount, formatDashboardCount } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

interface RankedProps {
  readonly title: string
  readonly description: string
  readonly metric: DashboardMetric<readonly DashboardRankedAmount[]>
  readonly language: DashboardLanguage
  readonly variant: 'products' | 'payments'
}

export function DashboardRankedAmounts({ title, description, metric, language, variant }: RankedProps): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const rows = metric.status === 'READY' ? metric.value : []
  const codes = [...new Set(rows.map(row => row.currencyCode))]
  const Icon = variant === 'products' ? Package : Wallet
  const color = variant === 'products' ? 'bg-brand' : 'bg-info'
  return (
    <UiPanel aria-label={title} className="min-w-0 space-y-3">
      <header className="flex min-w-0 items-center gap-2">
        <Icon size={19} className="shrink-0 text-brand" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 break-words text-sm font-semibold text-content">{title}</h3>
        <details className="group relative shrink-0">
          <summary aria-label={t('a11y.metricInfo', { name: title })} className="grid size-7 cursor-pointer list-none place-items-center rounded-app-sm text-content-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden"><Info size={15} aria-hidden="true" /></summary>
          <p className="absolute end-0 z-30 mt-1 hidden group-open:block w-56 max-w-[78vw] rounded-app-md border border-line bg-surface p-3 text-xs leading-5 text-content-secondary shadow-app-md">{description}</p>
        </details>
      </header>
      {metric.status !== 'READY' || rows.length === 0 ? (
        <p className="rounded-app-md bg-surface-secondary px-3 py-4 text-center text-xs text-content-muted">{t(metric.status === 'DENIED' ? 'states.deniedTitle' : metric.status === 'UNAVAILABLE' ? 'states.unavailable' : 'analytics.noData')}</p>
      ) : codes.map(code => {
        const group = rows.filter(row => row.currencyCode === code)
        const max = group.reduce((largest, row) => BigInt(row.amountMinor) > largest ? BigInt(row.amountMinor) : largest, 0n)
        return (
          <div key={code} className="space-y-2.5">
            <div className="flex items-center gap-2"><bdi className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-[11px] font-semibold text-content-secondary">{code}</bdi><span className="h-px flex-1 bg-line" aria-hidden="true" /></div>
            <ol className="space-y-2.5">
              {group.map((row, index) => (
                <li key={row.id} className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-app-sm bg-surface-secondary text-xs font-medium text-content-secondary">{variant === 'products' ? formatDashboardCount(index + 1, language) : <Wallet size={15} />}</span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                      <span className="min-w-0 break-words font-medium text-content" dir="auto">{row.name}</span>
                      <bdi className="min-w-0 break-words font-medium text-content-secondary tabular-nums">{formatDashboardAmount(row, language)}</bdi>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary" aria-hidden="true">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${dashboardBarRatio(BigInt(row.amountMinor), max) * 100}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )
      })}
    </UiPanel>
  )
}

export default function DashboardTopProducts({ metric, language }: { readonly metric: DashboardMetric<readonly DashboardRankedAmount[]>; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  return <DashboardRankedAmounts title={t('analytics.topProducts')} description={t('analytics.topProductsDescription')} metric={metric} language={language} variant="products" />
}
