// src/renderer/src/features/workspace/dashboard/components/DashboardAlerts.tsx

import { useId, useState, useRef } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, ChevronRight, Clock, PackageMinus, PackageX, Receipt, ClipboardList, CalendarClock, ShieldAlert, KeyRound, SlidersHorizontal, Check, CheckCircle2, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import { UiButton, UiIconButton } from '@renderer/components/ui/UiButton'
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
  return <form onSubmit={event => void submit(event)} className="space-y-2.5 rounded-app-md border border-line bg-surface-secondary p-3">
      <p className="flex items-start gap-1.5 text-xs text-content-secondary"><Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{t('alertSettings.description')}</p>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-content-secondary"><span>{t('alertSettings.lowStockUnits')}</span><input type="number" dir="ltr" min={1} max={DASHBOARD_MAX_LOW_STOCK_UNITS} step={1} value={low} onChange={event => { setLow(event.target.value); setStatus('idle') }} disabled={status === 'saving' || status === 'conflict'} className="block min-w-0 w-full rounded-app-md border border-line bg-field px-2.5 py-2 text-sm text-content" /></label>
        <label className="space-y-1 text-xs text-content-secondary"><span>{t('alertSettings.expiryWarningDays')}</span><input type="number" dir="ltr" min={1} max={DASHBOARD_MAX_EXPIRY_WARNING_DAYS} step={1} value={days} onChange={event => { setDays(event.target.value); setStatus('idle') }} disabled={status === 'saving' || status === 'conflict'} className="block min-w-0 w-full rounded-app-md border border-line bg-field px-2.5 py-2 text-sm text-content" /></label>
      </div>
      <UiButton type="submit" variant="primary" disabled={status === 'saving' || status === 'conflict'} icon={<Check size={16} />}>{t(status === 'saving' ? 'alertSettings.saving' : 'alertSettings.save')}</UiButton>
      {status !== 'idle' && status !== 'saving' && <p role="status" className={status === 'saved' ? 'text-xs text-content-secondary' : 'text-xs text-danger'}>{t(`alertSettings.${status}`)}</p>}
    </form>
}

export default function DashboardAlerts({ data, language, licenseExpiresAt }: { readonly data: DashboardAlertsResult; readonly language: DashboardLanguage; readonly licenseExpiresAt?: string }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const settingsId = useId()
  const [openScope, setOpenScope] = useState<string | null>(null)
  const scope = JSON.stringify([data.legalEntityId, data.branchId])
  const canConfigure = data.canConfigure && data.configuration !== null && data.configuration !== undefined
  const open = canConfigure && openScope === scope
  const visible = data.alerts.filter(alert => alert.count.status !== 'DENIED')
  const hasRestricted = data.alerts.some(alert => alert.count.status === 'DENIED')
  const positive = visible.filter(alert => alert.count.status === 'READY' && alert.count.value > 0)
  const unresolved = visible.filter(alert => alert.count.status === 'UNAVAILABLE')
  const hasVerified = visible.some(alert => alert.count.status === 'READY')
  return (
    <UiPanel aria-label={t('alerts.title')} className="min-w-0 space-y-2">
      <header className="flex min-w-0 items-center gap-2">
        <AlertTriangle size={19} className={positive.length ? 'shrink-0 text-warning' : 'shrink-0 text-content-secondary'} aria-hidden="true" />
        <h2 className="min-w-0 flex-1 break-words text-sm font-semibold text-content" title={t('alerts.currentDescription')}>{t('alerts.title')}</h2>
        {positive.length > 0 && <span className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-xs font-semibold text-warning tabular-nums" aria-label={t('alerts.count', { count: positive.length })}>{formatDashboardCount(positive.length, language)}</span>}
        {canConfigure && <UiIconButton variant="ghost" label={t('alertSettings.title')} icon={<SlidersHorizontal size={17} />} aria-expanded={open} aria-controls={settingsId} onClick={() => setOpenScope(open ? null : scope)} />}
      </header>
      {positive.length > 0 && <ul className="divide-y divide-line">
        {positive.map(alert => {
          const Icon = icons[alert.kind]
          const path = alert.destination && dashboardDestination(alert.destination)
          const label = t(`alerts.${alert.kind}`)
          const value = alert.count.status === 'READY' ? formatDashboardCount(alert.count.value, language) : '—'
          const row = (
            <>
              <span className={`grid size-8 shrink-0 place-items-center rounded-app-md bg-surface-secondary ${critical.has(alert.kind) ? 'text-danger' : 'text-warning'}`}><Icon size={17} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 break-words text-xs font-medium text-content">{label}</span>
              <bdi className="shrink-0 text-sm font-semibold text-content tabular-nums">{value}</bdi>
              {path && <ChevronRight size={15} className="shrink-0 text-content-muted rtl:rotate-180" aria-hidden="true" />}
            </>
          )
          return <li key={alert.kind}>{path ? <Link to={path} className="flex min-w-0 items-center gap-2 rounded-app-md px-1 py-2 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand">{row}<span className="sr-only">{t('a11y.openDetails', { name: label })}</span></Link> : <div className="flex min-w-0 items-center gap-2 px-1 py-2">{row}</div>}</li>
        })}
      </ul>}
      {positive.length === 0 && hasVerified && <div className="flex items-center gap-2 rounded-app-md bg-surface-secondary px-2.5 py-2 text-xs text-content-secondary"><CheckCircle2 size={17} className="shrink-0 text-success" aria-hidden="true" />{t('alerts.noVerifiedAlerts')}</div>}
      {unresolved.length > 0 && (
        <div className="space-y-1.5 rounded-app-md border border-line px-2.5 py-2">
          {unresolved.map(alert => (
            <div key={alert.kind} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
              <span className="min-w-0 break-words text-content-secondary">{t(`alerts.${alert.kind}`)}</span>
              <span className="text-content-muted">{t(alert.count.status === 'UNAVAILABLE' && alert.count.reason === 'CONFIGURATION_REQUIRED' ? 'alerts.configurationRequired' : 'states.unavailable')}</span>
            </div>
          ))}
        </div>
      )}
      {licenseExpiresAt && Number.isFinite(Date.parse(licenseExpiresAt)) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2 text-xs">
          <KeyRound size={16} className="shrink-0 text-content-secondary" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words text-content-secondary">{t('alerts.licenseExpiry')}</span>
          <time dateTime={licenseExpiresAt} className="text-content tabular-nums">{formatDashboardDate(licenseExpiresAt, language, data.period.timeZone)}</time>
        </div>
      )}
      <div id={settingsId} hidden={!open}>
        {open && data.configuration && (
          <AlertSettingsForm key={`${scope}:${data.configuration.version}`} configuration={data.configuration} legalEntityId={data.legalEntityId} branchId={data.branchId} />
        )}
      </div>
      {hasRestricted && <p className="flex items-center gap-1.5 text-xs text-content-muted"><ShieldAlert size={14} className="shrink-0" aria-hidden="true" />{t('alerts.restricted')}</p>}
      {!hasVerified && unresolved.length === 0 && !hasRestricted && <p className="text-xs text-content-muted">{t('analytics.noData')}</p>}
    </UiPanel>
  )
}
