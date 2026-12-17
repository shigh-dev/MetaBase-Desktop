// src/renderer/src/features/workspace/dashboard/WorkspaceDashboard.tsx

import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DashboardContextRequest, DashboardPeriodSelection } from '../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardLanguage } from './lib/dashboard-formatters'
import { dashboardRangeLabel } from './lib/dashboard-formatters'
import { useDashboardData, useDashboardAnalytics, useDashboardAlerts, useDashboardActivity } from './hooks/useDashboardData'
import DashboardHeader from './components/DashboardHeader'
import DashboardFilters from './components/DashboardFilters'
import DashboardStates from './components/DashboardStates'
import DashboardKpiGridComponent from './components/DashboardKpiGrid'
import DashboardPerformanceComponent from './components/DashboardPerformance'
import DashboardTopProductsComponent from './components/DashboardTopProducts'
import DashboardPaymentMethodsComponent from './components/DashboardPaymentMethods'
import DashboardCustomerGrowthComponent from './components/DashboardCustomerGrowth'
import DashboardAlertsComponent from './components/DashboardAlerts'
import DashboardQuickActionsComponent from './components/DashboardQuickActions'
import DashboardRecentActivityComponent from './components/DashboardRecentActivity'
import DashboardBranchAnalyticsComponent from './components/DashboardBranchAnalytics'

const DashboardKpiGrid = memo(DashboardKpiGridComponent)
const DashboardPerformance = memo(DashboardPerformanceComponent)
const DashboardTopProducts = memo(DashboardTopProductsComponent)
const DashboardPaymentMethods = memo(DashboardPaymentMethodsComponent)
const DashboardCustomerGrowth = memo(DashboardCustomerGrowthComponent)
const DashboardAlerts = memo(DashboardAlertsComponent)
const DashboardQuickActions = memo(DashboardQuickActionsComponent)
const DashboardRecentActivity = memo(DashboardRecentActivityComponent)
const DashboardBranchAnalytics = memo(DashboardBranchAnalyticsComponent)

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
  const refresh = useCallback((): void => { overview.refresh(); analytics.refresh(); alerts.refresh(); activity.refresh() }, [overview.refresh, analytics.refresh, alerts.refresh, activity.refresh])
  return <div className="mb-dashboard min-w-0 space-y-3" dir={language === 'en' ? 'ltr' : 'rtl'}>
    <DashboardHeader username={username} language={language} state={overview.state} secondaryStates={[alerts.state.status, activity.state.status, analytics.state.status]} refresh={refresh} />
    <DashboardFilters branchName={branchName || t('filters.noBranches')} period={period} onChange={setPeriod} />
    <DashboardStates state={overview.state} retry={overview.refresh} overview />
    {overview.state.data && <>
      <p className="text-xs text-content-muted">{dashboardRangeLabel(overview.state.data.period.fromDate, overview.state.data.period.toDate, language)} · {overview.state.data.period.timeZone}</p>
      {activity.state.data && <DashboardQuickActions actions={activity.state.data.actions} />}
      <DashboardKpiGrid snapshot={overview.state.data} language={language} />
      <section className="min-w-0 space-y-2.5" aria-label={t('analytics.title')}>
        <DashboardStates state={analytics.state} retry={analytics.refresh} />
        {analytics.state.data && <>
          <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <DashboardPerformance trend={analytics.state.data.trend} language={language} />
            <DashboardPaymentMethods metric={analytics.state.data.paymentMethods} language={language} />
          </div>
        </>}
      </section>
      <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div><DashboardStates state={alerts.state} retry={alerts.refresh} />{alerts.state.data && <DashboardAlerts data={alerts.state.data} language={language} licenseExpiresAt={licenseExpiresAt} />}</div>
        <div><DashboardStates state={activity.state} retry={activity.refresh} />{activity.state.data && <DashboardRecentActivity data={activity.state.data} language={language} />}</div>
      </div>
      {analytics.state.data && <div className="grid min-w-0 items-start gap-3 xl:grid-cols-2"><DashboardTopProducts metric={analytics.state.data.topProducts} language={language} /><DashboardCustomerGrowth trend={analytics.state.data.trend} language={language} /></div>}
      <DashboardBranchAnalytics request={request} sessionKey={sessionKey} language={language} enabled={enabled} />
    </>}
  </div>
}
