// src/renderer/src/features/workspace/dashboard/components/DashboardStates.tsx

import { AlertCircle, Database, ShieldAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardContextResult } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardDataState } from '../hooks/useDashboardData'

interface Props<T extends DashboardContextResult> {
  readonly state: DashboardDataState<T>
  readonly retry: () => void
  readonly overview?: boolean
}

export default function DashboardStates<T extends DashboardContextResult>({ state, retry, overview = false }: Props<T>): React.JSX.Element | null {
  const { t } = useTranslation('dashboard')
  if (state.status === 'READY' || state.status === 'REFRESHING') return null
  if (state.status === 'LOADING') return <div role="status" aria-label={t('states.loading')} className={overview ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-3"}>
    {Array.from({ length: overview ? 9 : 1 }, (_, index) => <div key={index} aria-hidden="true" className="h-32 rounded-2xl border border-line bg-surface p-5"><div className="h-3 w-24 rounded bg-surface-secondary" /><div className="mt-5 h-7 w-32 rounded bg-surface-secondary" /><div className="mt-4 h-3 w-20 rounded bg-surface-secondary" /></div>)}
  </div>
  if (state.status === 'STALE') return <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm text-content-secondary">{t('states.stale')}</p>
  const denied = state.status === 'DENIED'
  const idle = state.status === 'IDLE'
  const Icon = denied ? ShieldAlert : idle ? Database : AlertCircle
  return <div role={idle ? 'status' : 'alert'} className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-10 text-center">
    <Icon size={26} className="text-content-muted" aria-hidden="true" />
    <h2 className="font-semibold text-content">{t(idle ? 'filters.noBranches' : denied ? 'states.deniedTitle' : 'states.errorTitle')}</h2>
    {!idle && <p className="text-sm text-content-secondary">{t(denied ? 'states.deniedDescription' : 'states.errorDescription')}</p>}
    {!idle && <button type="button" onClick={retry} className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-content hover:bg-surface-secondary">{t('states.retry')}</button>}
  </div>
}
