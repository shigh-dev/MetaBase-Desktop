// src/renderer/src/features/workspace/dashboard/components/DashboardBranchAnalytics.tsx

import { useState } from 'react'
import { Building2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState<{ key: string; branchId: string } | null>(null)
  const selectionKey = JSON.stringify([sessionKey, request?.legalEntityId, request?.branchId, request?.period])
  const selected = selection?.key === selectionKey ? selection.branchId : ''
  const resource = useDashboardBranchAnalytics(request, sessionKey, enabled && open)
  const data = resource.state.data
  const branch = data?.branches.find(row => row.branchId === selected)
  const active = branch?.branchId ?? ''
  const status = (metric: DashboardMetric<unknown>): string => metric.status === 'DENIED' ? t('states.deniedTitle') : t('states.unavailable')
  const money = (metric: DashboardMoney): React.ReactNode => metric.status !== 'READY'
    ? <span className="text-xs text-content-muted">{status(metric)}</span>
    : metric.value.length ? <div className="space-y-1">{metric.value.map(row => <bdi key={row.currencyCode} className="block tabular-nums">{formatDashboardAmount(row, language)}</bdi>)}</div>
      : <bdi>{formatDashboardCount(0, language)}</bdi>
  const count = (metric: DashboardCount): React.ReactNode => metric.status === 'READY'
    ? <bdi className="tabular-nums">{formatDashboardCount(metric.value, language)}</bdi>
    : <span className="text-xs text-content-muted">{status(metric)}</span>
  const metrics = (values: DashboardBranchMetrics): React.ReactNode => <>
    {MONEY_KEYS.map(key => <td key={key} className="px-2.5 py-2 align-middle text-sm">{money(values[key])}</td>)}
    <td className="px-2.5 py-2 align-middle text-sm">{count(values.salesTransactions)}</td>
  </>
  return <section className="mb-panel space-y-3 rounded-app-lg border border-line bg-surface p-4" aria-label={t('branches.title')}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><Building2 size={20} aria-hidden="true" /><h2 className="text-base font-semibold text-content">{t('branches.title')}</h2></div>
      <button type="button" aria-expanded={open} aria-disabled={!enabled && !open} disabled={!enabled && !open} className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-content hover:bg-surface-secondary" onClick={() => { setOpen(value => !value); setSelection(null) }}>{t(open ? 'branches.hide' : 'branches.show')}</button>
    </div>
    <p className="text-xs text-content-secondary">{t('branches.description')}</p>
    {open && <>
      <DashboardStates state={resource.state} retry={resource.refresh} />
      {data && <>
        <p className="text-xs text-content-muted">{dashboardRangeLabel(data.period.fromDate, data.period.toDate, language)} · <bdi>{data.period.timeZone}</bdi> · {t('header.lastUpdated', { time: formatDashboardDate(data.asOfUtc, language, data.period.timeZone, true) })}</p>
        <label className="flex flex-wrap items-center gap-2 text-sm text-content-secondary">{t('filters.branch')}
          <select value={active} onChange={event => setSelection({ key: selectionKey, branchId: event.target.value })} className="min-h-9 rounded-lg border border-line bg-field px-3 text-sm text-content">
            <option value="">{t('filters.allBranches')}</option>
            {data.branches.map(row => <option key={row.branchId} value={row.branchId}>{row.name} ({row.code})</option>)}
          </select>
        </label>
        <div className="mb-table-scroll"><table className="mb-table w-full min-w-[680px] text-start" data-density="compact">
          <thead className="border-b border-line text-xs text-content-secondary"><tr><th scope="col" className="px-3 py-2 text-start">{t('filters.branch')}</th>{MONEY_KEYS.map(key => <th key={key} scope="col" className="px-3 py-2 text-start">{t(`kpi.${key}`)}</th>)}<th scope="col" className="px-3 py-2 text-start">{t('kpi.salesTransactions')}</th></tr></thead>
          <tbody>{(branch ? [branch] : data.branches).map(row => <tr key={row.branchId} className="border-b border-line"><th scope="row" className="px-2.5 py-2 text-start align-middle text-sm font-medium text-content">{row.name}<bdi className="block text-xs text-content-muted">{row.code}</bdi></th>{metrics(row.metrics)}</tr>)}</tbody>
          {!branch && <tfoot className="bg-surface-secondary font-semibold text-content"><tr><th scope="row" className="px-3 py-3 text-start text-sm">{t('branches.total')}</th>{metrics(data.totals)}</tr></tfoot>}
        </table></div>
        <p className="text-xs text-content-muted">{t('branches.totalNote')} {t('states.multipleCurrencies')}</p>
      </>}
    </>}
  </section>
}
