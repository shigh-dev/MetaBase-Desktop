// src/renderer/src/features/workspace/dashboard/components/DashboardStates.tsx

import { AlertCircle, Database, ShieldAlert } from 'lucide-react'
import { UiFeedback } from '@renderer/components/ui/UiFeedback'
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
  if (state.status === 'LOADING') return <UiFeedback kind="loading" className={overview?'min-h-16':''}>{t('states.loading')}</UiFeedback>
  if (state.status === 'STALE') return <p role="status" className="rounded-app-md border border-line bg-surface p-3 text-sm text-content-secondary">{t('states.stale')}</p>
  const denied = state.status === 'DENIED'
  const idle = state.status === 'IDLE'
  const Icon = denied ? ShieldAlert : idle ? Database : AlertCircle
  return <div role={idle ? 'status' : 'alert'} className="mb-panel flex flex-col items-center gap-3 rounded-app-lg border border-line bg-surface px-6 py-6 text-center">
    <Icon size={26} className="text-content-muted" aria-hidden="true" />
    <h2 className="font-semibold text-content">{t(idle ? 'filters.noBranches' : denied ? 'states.deniedTitle' : 'states.errorTitle')}</h2>
    {!idle && <p className="text-sm text-content-secondary">{t(denied ? 'states.deniedDescription' : 'states.errorDescription')}</p>}
    {!idle && <button type="button" onClick={retry} className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-content hover:bg-surface-secondary">{t('states.retry')}</button>}
  </div>
}
