// src/renderer/src/features/workspace/dashboard/components/DashboardHeader.tsx
import { Activity, AlertCircle, Clock3, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiIconButton } from '@renderer/components/ui/UiButton'
import { UiTooltip } from '@renderer/components/ui/UiTooltip'
import type { DashboardDataState } from '../hooks/useDashboardData'
import { formatDashboardDate, formatDashboardTime } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

interface Props {
  readonly language: DashboardLanguage
  readonly state: DashboardDataState
  readonly secondaryStates?: readonly DashboardDataState['status'][]
  readonly refresh: () => void
  readonly enabled: boolean
}

export default function DashboardHeader({ language, state, secondaryStates = [], refresh, enabled }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const statuses = [state.status, ...secondaryStates]
  const updating = enabled && statuses.some(status => status === 'LOADING' || status === 'REFRESHING')
  const autoRefresh = state.status === 'READY' && statuses.every(status => status === 'READY' || status === 'DENIED') && typeof window.api?.businessEvents?.subscribe === 'function'
  const impaired = statuses.some(status => status === 'ERROR' || status === 'STALE') || state.status === 'DENIED'
  const status = t(updating ? 'live.updating' : impaired ? 'states.partial' : autoRefresh ? 'live.active' : 'live.unavailable')
  const StatusIcon = impaired ? AlertCircle : Activity
  return (
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-app-lg bg-brand-soft text-brand"><Activity size={20} aria-hidden="true" /></span>
        <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">{t('header.title')}</h1>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {state.data && (
          <span className="inline-flex items-center gap-1.5 text-xs text-content-muted" title={t('header.lastUpdated', { time: formatDashboardDate(state.data.asOfUtc, language, state.data.period.timeZone, true) })}>
            <Clock3 size={14} aria-hidden="true" />
            <time dateTime={state.data.asOfUtc} dir="auto" aria-label={t('header.lastUpdated', { time: formatDashboardDate(state.data.asOfUtc, language, state.data.period.timeZone, true) })}>
              {formatDashboardTime(state.data.asOfUtc, language, state.data.period.timeZone)}
            </time>
          </span>
        )}
        <span role="status" title={status} className={`inline-flex items-center gap-1.5 rounded-app-md border border-line bg-surface px-2 py-1.5 text-xs ${impaired ? 'text-warning' : autoRefresh && !updating ? 'text-success' : 'text-content-muted'}`}>
          <StatusIcon size={15} aria-hidden="true" />
          <span>{status}</span>
        </span>
        <UiTooltip text={t('a11y.refresh')}>
          {id => <UiIconButton aria-describedby={id} label={t('a11y.refresh')} onClick={refresh} disabled={!enabled || updating} icon={<RefreshCw size={17} className={updating ? 'animate-spin motion-reduce:animate-none' : ''} />} />}
        </UiTooltip>
      </div>
    </header>
  )
}
