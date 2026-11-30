// src/renderer/src/features/workspace/dashboard/components/DashboardHeader.tsx

import { Activity, Clock3, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardDataState } from '../hooks/useDashboardData'
import type { DashboardLanguage } from '../lib/dashboard-formatters'
import { formatDashboardDate } from '../lib/dashboard-formatters'

interface Props {
  readonly username: string
  readonly language: DashboardLanguage
  readonly state: DashboardDataState
  readonly secondaryStates?: readonly DashboardDataState['status'][]
  readonly refresh: () => void
}

export default function DashboardHeader({ username, language, state, secondaryStates = [], refresh }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const statuses = [state.status, ...secondaryStates]
  const updating = statuses.some(status => status === 'LOADING' || status === 'REFRESHING')
  const live = state.status === 'READY' && statuses.every(status => status === 'READY' || status === 'DENIED') && typeof window.api?.businessEvents?.subscribe === 'function'
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-2">
        <p className="text-xs font-medium text-content-muted">{t('header.welcome', { name: username })}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-content sm:text-3xl">{t('header.title')}</h1>
        <p className="text-sm leading-6 text-content-secondary">{t('header.description')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs text-content-secondary" role="status">
          <Activity size={16} className={live ? 'text-emerald-500' : 'text-content-muted'} aria-hidden="true" />
          {t(updating ? 'live.updating' : live ? 'live.active' : 'live.unavailable')}
        </div>
        <button type="button" onClick={refresh} disabled={updating} aria-label={t('a11y.refresh')} title={t('a11y.refresh')}
          className="flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">
          <RefreshCw size={16} className={updating ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />
        </button>
        {state.data && <p className="flex basis-full items-center gap-2 text-xs text-content-muted"><Clock3 size={13} aria-hidden="true" />{t('header.lastUpdated', { time: formatDashboardDate(state.data.asOfUtc, language, state.data.period.timeZone, true) })}</p>}
      </div>
    </header>
  )
}
