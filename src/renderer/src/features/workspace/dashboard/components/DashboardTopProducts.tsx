import { useMemo } from 'react'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '@renderer/components/ui/UiTable'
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
  const groups=useMemo(()=>{const map=new Map<string,DashboardRankedAmount[]>();if(metric.status==='READY')for(const row of metric.value){const group=map.get(row.currencyCode);if(group)group.push(row);else map.set(row.currencyCode,[row])}return map},[metric])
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
      {metric.status !== 'READY' || groups.size === 0 ? (
        <p className="rounded-app-md bg-surface-secondary px-3 py-4 text-center text-xs text-content-muted">{t(metric.status === 'DENIED' ? 'states.deniedTitle' : metric.status === 'UNAVAILABLE' ? 'states.unavailable' : 'analytics.noData')}</p>
      ) : [...groups].map(([code,group]) => {
        const max = group.reduce((largest, row) => BigInt(row.amountMinor) > largest ? BigInt(row.amountMinor) : largest, 0n)
        return (
          <div key={code} className="space-y-2.5">
            <div className="flex items-center gap-2"><bdi className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-[11px] font-semibold text-content-secondary">{code}</bdi><span className="h-px flex-1 bg-line" aria-hidden="true" /></div>
            <UiTable density="compact" label={title+' '+code}>
              <UiTableHead><tr><UiTh align="center">#</UiTh><UiTh>{language==='en'?'Name':language==='ps'?'نوم':'نام'}</UiTh><UiTh align="end">{language==='en'?'Amount':language==='ps'?'مبلغ':'مبلغ'}</UiTh></tr></UiTableHead>
              <tbody>{group.map((row,index)=><tr key={row.id}><UiTd align="center">{variant==='products'?formatDashboardCount(index+1,language):<Wallet size={15} aria-hidden="true"/>}</UiTd><UiTd><UiCellText value={row.name}/><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-secondary" aria-hidden="true"><div className={`h-full rounded-full ${color}`} style={{width:`${dashboardBarRatio(BigInt(row.amountMinor),max)*100}%`}}/></div></UiTd><UiTd numeric><bdi>{formatDashboardAmount(row,language)}</bdi></UiTd></tr>)}</tbody>
            </UiTable>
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
