// src/renderer/src/features/workspace/dashboard/components/DashboardAlerts.tsx

import { useState, useRef } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, ChevronRight, Clock, PackageMinus, PackageX, Receipt, ClipboardList, CalendarClock, ShieldAlert, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DASHBOARD_METHODS, DASHBOARD_MAX_LOW_STOCK_UNITS, DASHBOARD_MAX_EXPIRY_WARNING_DAYS, isDashboardAlertSettingsRequest } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardAlertSettingsResult, DashboardAlertConfiguration, DashboardAlertsResult, DashboardAlertKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'
import { formatDashboardCount, formatDashboardDate } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const icons = { outOfStock: PackageX, lowStock: PackageMinus, expired: AlertTriangle, expiringSoon: CalendarClock, overdueReceivables: Receipt, overduePayables: Receipt, incompleteDocuments: ClipboardList, pendingApproval: Clock } satisfies Record<DashboardAlertKind, typeof PackageX>
const critical = new Set<DashboardAlertKind>(['expired', 'outOfStock'])

function AlertSettingsForm({ configuration, legalEntityId, branchId }: { readonly configuration: DashboardAlertConfiguration; readonly legalEntityId: string; readonly branchId: string }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const [low, setLow] = useState(configuration.lowStockUnits?.toString() ?? '')
  const [days, setDays] = useState(configuration.expiryWarningDays?.toString() ?? '')
  const [version, setVersion] = useState(configuration.version)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle')
  const busy = useRef(false)
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy.current) return
    const request = { legalEntityId, branchId, version, lowStockUnits: low === '' ? null : Number(low), expiryWarningDays: days === '' ? null : Number(days) }
    if (!isDashboardAlertSettingsRequest(request)) { setStatus('error'); return }
    busy.current = true
    setStatus('saving')
    try {
      const result = await window.api.rpc.invoke<DashboardAlertSettingsResult>(DASHBOARD_METHODS.UPDATE_ALERT_SETTINGS, request)
      if (result.legalEntityId !== legalEntityId || result.branchId !== branchId || result.configuration.version !== version + (result.changed ? 1 : 0) || result.configuration.lowStockUnits !== request.lowStockUnits || result.configuration.expiryWarningDays !== request.expiryWarningDays) throw new Error('INVALID_RPC_RESPONSE')
      setVersion(result.configuration.version)
      setStatus('saved')
    } catch (error) {
      setStatus(error instanceof Error && error.message === 'CONFLICT' ? 'conflict' : 'error')
    } finally { busy.current = false }
  }
  return <form onSubmit={event => void submit(event)} className="mt-3 space-y-3">
      <p className="text-xs text-content-secondary">{t('alertSettings.description')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-content-secondary"><span>{t('alertSettings.lowStockUnits')}</span><input type="number" dir="ltr" min={1} max={DASHBOARD_MAX_LOW_STOCK_UNITS} step={1} value={low} onChange={event => { setLow(event.target.value); setStatus('idle') }} disabled={status === 'saving' || status === 'conflict'} className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content" /></label>
        <label className="space-y-1 text-xs text-content-secondary"><span>{t('alertSettings.expiryWarningDays')}</span><input type="number" dir="ltr" min={1} max={DASHBOARD_MAX_EXPIRY_WARNING_DAYS} step={1} value={days} onChange={event => { setDays(event.target.value); setStatus('idle') }} disabled={status === 'saving' || status === 'conflict'} className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content" /></label>
      </div>
      <button type="submit" disabled={status === 'saving' || status === 'conflict'} className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-content hover:bg-surface-secondary disabled:opacity-50">{t(status === 'saving' ? 'alertSettings.saving' : 'alertSettings.save')}</button>
      {status !== 'idle' && status !== 'saving' && <p role="status" className={status === 'saved' ? 'text-xs text-content-secondary' : 'text-xs text-danger'}>{t(`alertSettings.${status}`)}</p>}
    </form>
}

export default function DashboardAlerts({ data, language, licenseExpiresAt }: { readonly data: DashboardAlertsResult; readonly language: DashboardLanguage; readonly licenseExpiresAt?: string }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const visible = data.alerts.filter(alert => alert.count.status !== 'DENIED')
  const hasRestricted = data.alerts.some(alert => alert.count.status === 'DENIED')
  const positive = visible.filter(alert => alert.count.status === 'READY' && alert.count.value > 0)
  const unresolved = visible.filter(alert => alert.count.status === 'UNAVAILABLE')
  return <section aria-label={t('alerts.title')} className="mb-panel min-w-0 rounded-app-lg border border-line bg-surface p-4 sm:p-4">
    <div className="mb-2 flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-app-md bg-surface-secondary text-content-secondary"><AlertTriangle size={20} aria-hidden="true" /></span><div><h2 className="font-semibold text-content">{t('alerts.title')}</h2><p className="text-xs text-content-muted">{t('alerts.currentDescription')}</p></div></div>
    <div className="divide-y divide-line">
      {positive.map(alert => {
        const Icon = icons[alert.kind]
        const path = alert.destination && dashboardDestination(alert.destination)
        const row = <><Icon size={18} className={critical.has(alert.kind) ? 'shrink-0 text-danger' : 'shrink-0 text-content-secondary'} aria-hidden="true" /><span className="min-w-0 flex-1 text-sm font-medium text-content">{t(`alerts.${alert.kind}`)}</span><span className="rounded-full bg-surface-secondary px-2 py-1 tabular-nums text-xs font-semibold text-content">{alert.count.status === 'READY' ? formatDashboardCount(alert.count.value, language) : '—'}</span>{path && <ChevronRight size={16} className="shrink-0 text-content-muted rtl:rotate-180" aria-hidden="true" />}</>
        return path ? <Link key={alert.kind} to={path} className="flex items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand" aria-label={t('a11y.openDetails', { name: t(`alerts.${alert.kind}`) })}>{row}</Link> : <div key={alert.kind} className="flex items-center gap-3 px-1.5 py-2">{row}</div>
      })}
      {licenseExpiresAt && Number.isFinite(Date.parse(licenseExpiresAt)) && <div className="flex items-center gap-3 px-1.5 py-2"><KeyRound size={18} className="shrink-0 text-content-secondary" aria-hidden="true" /><span className="flex-1 text-sm text-content">{t('alerts.licenseExpiry')}</span><span className="text-xs text-content-secondary">{formatDashboardDate(licenseExpiresAt, language, data.period.timeZone)}</span></div>}
    </div>
    {positive.length === 0 && visible.some(alert => alert.count.status === 'READY') && <p className="py-3 text-sm text-content-secondary">{t('alerts.noVerifiedAlerts')}</p>}
    {unresolved.length > 0 && <div className="mt-3 space-y-2 rounded-app-md bg-surface-secondary p-3">{unresolved.map(alert => <div key={alert.kind} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-content-secondary">{t(`alerts.${alert.kind}`)}</span><span className="text-content-muted">{t(alert.count.status === 'UNAVAILABLE' && alert.count.reason === 'CONFIGURATION_REQUIRED' ? 'alerts.configurationRequired' : 'states.unavailable')}</span></div>)}</div>}
    {data.canConfigure && data.configuration && <details key={`${data.legalEntityId}:${data.branchId}`} className="mt-4 rounded-app-md border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold text-content focus-visible:outline-2 focus-visible:outline-brand">{t('alertSettings.title')}</summary>
      <AlertSettingsForm key={data.configuration.version} configuration={data.configuration} legalEntityId={data.legalEntityId} branchId={data.branchId} />
    </details>}
    {hasRestricted && <p className="mt-3 flex items-center gap-2 text-xs text-content-muted"><ShieldAlert size={14} aria-hidden="true" />{t('alerts.restricted')}</p>}
  </section>
}
