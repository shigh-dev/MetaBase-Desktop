// src/renderer/src/features/workspace/dashboard/components/DashboardStates.tsx
import { AlertCircle, Clock3, Database, RefreshCw, ShieldAlert } from 'lucide-react'
import { UiIconButton } from '@renderer/components/ui/UiButton'
import { useTranslation } from 'react-i18next'
import type { DashboardContextResult } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardDataState } from '../hooks/useDashboardData'

interface Props<T extends DashboardContextResult> {
  readonly state: DashboardDataState<T>
  readonly retry: () => void
  readonly overview?: boolean
  readonly waiting?: boolean
}

export default function DashboardStates<T extends DashboardContextResult>({ state, retry, overview = false, waiting = false }: Props<T>): React.JSX.Element | null {
  const { t } = useTranslation('dashboard')
  if (state.status === 'READY' || state.status === 'REFRESHING') return null
  if (state.status === 'IDLE' && !overview) return null

  if (state.status === 'LOADING' || (state.status === 'IDLE' && waiting)) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{t('states.loading')}</span>
        {overview ? (
          <div aria-hidden="true" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2.5">
            {[0, 1, 2, 3].map(item => <div key={item} className="mb-panel min-w-0 space-y-3 p-3"><div className="h-3 w-20 max-w-full rounded bg-surface-secondary" /><div className="h-6 w-28 max-w-full rounded bg-surface-secondary" /></div>)}
          </div>
        ) : <div aria-hidden="true" className="mb-panel flex h-9 items-center px-3"><div className="h-2 w-24 rounded bg-surface-secondary" /></div>}
      </div>
    )
  }

  const denied = state.status === 'DENIED'
  const idle = state.status === 'IDLE'
  const stale = state.status === 'STALE'
  const Icon = denied ? ShieldAlert : idle ? Database : stale ? Clock3 : AlertCircle
  const label = t(idle ? 'filters.noBranches' : denied ? 'states.deniedTitle' : stale ? 'states.stale' : 'states.errorTitle')
  return (
    <div role={idle || stale ? 'status' : 'alert'} className="mb-panel flex min-w-0 items-center gap-2.5 p-2.5">
      <Icon size={18} className={`shrink-0 ${idle ? 'text-content-muted' : stale ? 'text-warning' : denied ? 'text-content-secondary' : 'text-danger'}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words text-sm text-content-secondary" title={denied ? t('states.deniedDescription') : !idle && !stale ? t('states.errorDescription') : undefined}>{label}</span>
      {!idle && <UiIconButton label={t('states.retry')} icon={<RefreshCw size={16} />} onClick={retry} />}
    </div>
  )
}
