// src/renderer/src/features/workspace/dashboard/WorkspaceDashboard.tsx

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DashboardContextRequest, DashboardPeriodSelection } from '../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardLanguage } from './lib/dashboard-formatters'
import { dashboardRangeLabel } from './lib/dashboard-formatters'
import { useDashboardData, useDashboardAnalytics, useDashboardAlerts, useDashboardActivity } from './hooks/useDashboardData'
import DashboardHeader from './components/DashboardHeader'
import DashboardFilters from './components/DashboardFilters'
import DashboardStates from './components/DashboardStates'
import DashboardKpiGrid from './components/DashboardKpiGrid'
import DashboardPerformance from './components/DashboardPerformance'
import DashboardTopProducts from './components/DashboardTopProducts'
import DashboardPaymentMethods from './components/DashboardPaymentMethods'
import DashboardCustomerGrowth from './components/DashboardCustomerGrowth'
import DashboardAlerts from './components/DashboardAlerts'
import DashboardQuickActions from './components/DashboardQuickActions'
import DashboardRecentActivity from './components/DashboardRecentActivity'
import DashboardBranchAnalytics from './components/DashboardBranchAnalytics'

interface Props {
  readonly licenseExpiresAt?: string
  readonly username: string
  readonly language: DashboardLanguage
  readonly legalEntityId: string | null
  readonly branchId: string | null
  readonly branchName: string
  readonly sessionKey: string
  readonly enabled: boolean
}

export default function WorkspaceDashboard({ licenseExpiresAt, username, language, legalEntityId, branchId, branchName, sessionKey, enabled }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const [period, setPeriod] = useState<DashboardPeriodSelection>({ kind: 'TODAY' })
  const request = useMemo<DashboardContextRequest | null>(() => legalEntityId && branchId ? { legalEntityId, branchId, period } : null, [legalEntityId, branchId, period])
  const overview = useDashboardData(request, sessionKey, enabled)
  const analytics = useDashboardAnalytics(request, sessionKey, enabled && overview.state.data !== null)
  const alertsRequest = useMemo<DashboardContextRequest | null>(() => legalEntityId && branchId ? { legalEntityId, branchId, period: { kind: 'TODAY' } } : null, [legalEntityId, branchId])
  const alerts = useDashboardAlerts(alertsRequest, sessionKey, enabled && overview.state.status !== 'DENIED')
  const activity = useDashboardActivity(request, sessionKey, enabled && overview.state.data !== null)
  const refresh = (): void => { overview.refresh(); analytics.refresh(); alerts.refresh(); activity.refresh() }
  return <div className="min-w-0 space-y-6" dir={language === 'en' ? 'ltr' : 'rtl'}>
    <DashboardHeader username={username} language={language} state={overview.state} refresh={refresh} />
    <DashboardFilters branchName={branchName || t('filters.noBranches')} period={period} onChange={setPeriod} />
    <DashboardStates state={overview.state} retry={overview.refresh} />
    {overview.state.data && <>
      <p className="text-xs text-content-muted">{dashboardRangeLabel(overview.state.data.period.fromDate, overview.state.data.period.toDate, language)} · {overview.state.data.period.timeZone}</p>
      <DashboardKpiGrid snapshot={overview.state.data} language={language} />
      <DashboardBranchAnalytics request={request} sessionKey={sessionKey} language={language} enabled={enabled} />
      {activity.state.data && <DashboardQuickActions actions={activity.state.data.actions} />}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div><DashboardStates state={alerts.state} retry={alerts.refresh} />{alerts.state.data && <DashboardAlerts data={alerts.state.data} language={language} licenseExpiresAt={licenseExpiresAt} />}</div>
        <div><DashboardStates state={activity.state} retry={activity.refresh} />{activity.state.data && <DashboardRecentActivity data={activity.state.data} language={language} />}</div>
      </div>
      <section className="space-y-3" aria-label={t('analytics.title')}>
        <h2 className="text-base font-semibold text-content">{t('analytics.title')}</h2>
        <DashboardStates state={analytics.state} retry={analytics.refresh} />
        {analytics.state.data && <>
          <DashboardPerformance trend={analytics.state.data.trend} language={language} />
          <div className="grid gap-3 lg:grid-cols-2"><DashboardTopProducts metric={analytics.state.data.topProducts} language={language} /><DashboardPaymentMethods metric={analytics.state.data.paymentMethods} language={language} /></div>
          <DashboardCustomerGrowth trend={analytics.state.data.trend} language={language} />
        </>}
      </section>
    </>}
  </div>
}
