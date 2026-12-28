// src/renderer/src/features/workspace/dashboard/components/DashboardBranchAnalytics.tsx
import { useId, useState } from 'react'
import { Building2, ChevronDown, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiIconButton } from '@renderer/components/ui/UiButton'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import type { DashboardBranchMetrics, DashboardContextRequest, DashboardMoney, DashboardCount, DashboardMetric } from '../../../../../../shared/contracts/dashboard/dashboard'
import { useDashboardBranchAnalytics } from '../hooks/useDashboardData'
import { dashboardRangeLabel, formatDashboardAmount, formatDashboardCount, formatDashboardDate } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'
import DashboardStates from './DashboardStates'

interface Props {
  readonly request: DashboardContextRequest | null
  readonly sessionKey: string
  readonly language: DashboardLanguage
  readonly enabled: boolean
}

const MONEY_KEYS = ['netSales', 'purchases', 'grossProfit'] as const

export default function DashboardBranchAnalytics({ request, sessionKey, language, enabled }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const tableId = useId()
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState<{ key: string; branchId: string } | null>(null)
  const selectionKey = JSON.stringify([sessionKey, request?.legalEntityId, request?.branchId, request?.period])
  const selected = selection?.key === selectionKey ? selection.branchId : ''
  const resource = useDashboardBranchAnalytics(request, sessionKey, enabled && open)
  const data = resource.state.data
  const branch = data?.branches.find(row => row.branchId === selected)
  const active = branch?.branchId ?? ''
  const status = (metric: DashboardMetric<unknown>): string => t(metric.status === 'DENIED' ? 'states.deniedTitle' : 'states.unavailable')
  const money = (metric: DashboardMoney): React.ReactNode => metric.status !== 'READY'
    ? <span className="text-xs text-content-muted">{status(metric)}</span>
    : metric.value.length ? <div className="space-y-1">{metric.value.map(row => <bdi key={row.currencyCode} className="block mb-pro-number">{formatDashboardAmount(row, language)}</bdi>)}</div>
      : <bdi>{formatDashboardCount(0, language)}</bdi>
  const count = (metric: DashboardCount): React.ReactNode => metric.status === 'READY'
    ? <bdi className="mb-pro-number">{formatDashboardCount(metric.value, language)}</bdi>
    : <span className="text-xs text-content-muted">{status(metric)}</span>
  const metrics = (values: DashboardBranchMetrics): React.ReactNode => <>
    {MONEY_KEYS.map(key => <td key={key} className="text-sm" data-numeric="true">{money(values[key])}</td>)}
    <td className="text-sm" data-numeric="true">{count(values.salesTransactions)}</td>
  </>

  return (
    <UiPanel aria-label={t('branches.title')} className="min-w-0 space-y-2.5">
      <header className="flex min-w-0 items-center gap-2">
        <Building2 size={19} className="shrink-0 text-brand" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 break-words text-sm font-semibold text-content">{t('branches.title')}</h2>
        <UiIconButton variant="ghost" label={t(open ? 'branches.hide' : 'branches.show')} aria-expanded={open} aria-controls={tableId} disabled={!enabled && !open} icon={<ChevronDown size={19} className={open ? 'rotate-180' : ''} />} onClick={() => { setOpen(value => !value); setSelection(null) }} />
      </header>
      <div id={tableId} hidden={!open}>
        {open && (
          <div className="min-w-0 space-y-2.5 border-t border-line pt-2.5">
            <DashboardStates state={resource.state} retry={resource.refresh} />
            {data && (
              <>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <label className="flex min-w-0 items-center gap-1.5">
                    <Building2 size={16} className="shrink-0 text-content-muted" aria-hidden="true" />
                    <span className="sr-only">{t('filters.branch')}</span>
                    <select value={active} onChange={event => setSelection({ key: selectionKey, branchId: event.target.value })} className="min-h-9 min-w-0 max-w-full rounded-app-md border border-line bg-field px-2.5 text-xs text-content">
                      <option value="">{t('filters.allBranches')}</option>
                      {data.branches.map(row => <option key={row.branchId} value={row.branchId}>{row.name} ({row.code})</option>)}
                    </select>
                  </label>
                  <span className="text-xs text-content-muted" title={`${data.period.timeZone} · ${t('header.lastUpdated', { time: formatDashboardDate(data.asOfUtc, language, data.period.timeZone, true) })}`}>{dashboardRangeLabel(data.period.fromDate, data.period.toDate, language)}</span>
                  <details className="group relative ms-auto">
                    <summary aria-label={t('a11y.metricInfo', { name: t('branches.title') })} className="grid size-7 cursor-pointer list-none place-items-center rounded-app-sm text-content-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden"><Info size={15} aria-hidden="true" /></summary>
                    <div className="absolute end-0 z-30 mt-1 hidden group-open:block w-72 max-w-[78vw] space-y-2 rounded-app-md border border-line bg-surface p-3 text-xs leading-5 text-content-secondary shadow-app-md">
                      <p>{t('branches.description')}</p><p>{t('branches.totalNote')}</p><p>{t('states.multipleCurrencies')}</p><bdi>{data.period.timeZone}</bdi>
                    </div>
                  </details>
                </div>
                <div className="mb-pro-table-scroll" role="region" aria-label={t('branches.title')} tabIndex={0}>
                  <table className="mb-table mb-pro-table w-full min-w-[600px] text-start" data-density="compact">
                    <thead><tr><th scope="col">{t('filters.branch')}</th>{MONEY_KEYS.map(key => <th key={key} scope="col" data-align="end">{t(`kpi.${key}`)}</th>)}<th scope="col" data-align="end">{t('kpi.salesTransactions')}</th></tr></thead>
                    <tbody>{(branch ? [branch] : data.branches).map(row => <tr key={row.branchId}><th scope="row" className="text-sm font-medium text-content"><span className="mb-pro-text" title={row.name} tabIndex={row.name.length>24?0:undefined}>{row.name}</span><bdi className="block text-xs text-content-muted">{row.code}</bdi></th>{metrics(row.metrics)}</tr>)}</tbody>
                    {!branch && <tfoot className="bg-surface-secondary font-semibold text-content"><tr><th scope="row">{t('branches.total')}</th>{metrics(data.totals)}</tr></tfoot>}
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </UiPanel>
  )
}
