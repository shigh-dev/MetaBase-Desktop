// src/renderer/src/features/workspace/dashboard/components/DashboardPaymentMethods.tsx
import { useTranslation } from 'react-i18next'
import type { DashboardMetric, DashboardRankedAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardLanguage } from '../lib/dashboard-formatters'
import { DashboardRankedAmounts } from './DashboardTopProducts'

export default function DashboardPaymentMethods({ metric, language }: { readonly metric: DashboardMetric<readonly DashboardRankedAmount[]>; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  return <DashboardRankedAmounts title={t('analytics.paymentMethods')} description={t('analytics.paymentMethodsDescription')} metric={metric} language={language} variant="payments" />
}
