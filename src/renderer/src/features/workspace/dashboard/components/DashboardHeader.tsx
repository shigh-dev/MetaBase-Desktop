// src/renderer/src/features/workspace/dashboard/components/DashboardHeader.tsx

import { Activity, Clock3, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiPageHeader } from '@renderer/components/ui/UiPageHeader'
import { UiIconButton } from '@renderer/components/ui/UiButton'
import { UiStatusBadge } from '@renderer/components/ui/UiStatusBadge'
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
  return <UiPageHeader title={t('header.title')} description={<span title={t('header.description')}>{t('header.welcome',{name:username})}</span>} actions={<>
    {state.data&&<span className="flex items-center gap-1.5 text-xs text-content-muted"><Clock3 size={13} aria-hidden="true"/>{t('header.lastUpdated',{time:formatDashboardDate(state.data.asOfUtc,language,state.data.period.timeZone,true)})}</span>}
    <span role="status"><UiStatusBadge tone={live?'success':'neutral'}><Activity size={13} className="inline me-1" aria-hidden="true"/>{t(updating?'live.updating':live?'live.active':'live.unavailable')}</UiStatusBadge></span>
    <UiIconButton label={t('a11y.refresh')} onClick={refresh} disabled={updating} icon={<RefreshCw size={16} className={updating?'animate-spin motion-reduce:animate-none':''}/>}/>
  </>}/>
}
