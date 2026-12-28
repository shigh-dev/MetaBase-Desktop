// src/renderer/src/features/workspace/dashboard/components/DashboardRecentActivity.tsx
import { Activity, ShoppingCart, Truck, Undo2, HandCoins, Wallet, UserRoundPlus, Package, ChevronRight, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router'
import { UiTable, UiTableHead, UiTh, UiTd } from '@renderer/components/ui/UiTable'
import { UiPanel } from '@renderer/components/ui/UiPanel'
import { useTranslation } from 'react-i18next'
import type { DashboardActivityResult, DashboardActivityKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'
import { formatDashboardDate, formatDashboardShortDate } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const icons: Readonly<Partial<Record<DashboardActivityKind, typeof ShoppingCart>>> = { sale: ShoppingCart, salesReturn: Undo2, purchase: Truck, purchaseReturn: Undo2, receipt: HandCoins, payment: Wallet, customerCreated: UserRoundPlus, inventoryMovement: Package }

export default function DashboardRecentActivity({ data, language }: { readonly data: DashboardActivityResult; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const rows = data.items.flatMap(item => {
    const Icon = icons[item.kind]
    const path = dashboardDestination(item.destination)
    return path && Icon ? [{ item, Icon, path }] : []
  })
  return (
    <UiPanel aria-label={t('activity.title')} className="min-w-0 space-y-2">
      <header className="flex min-w-0 items-center gap-2" title={t('activity.scopeDescription')}>
        <Activity size={19} className="shrink-0 text-brand" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 break-words text-sm font-semibold text-content">{t('activity.title')}</h2>
      </header>
      {rows.length === 0 ? <p className="rounded-app-md bg-surface-secondary px-3 py-4 text-center text-xs text-content-muted">{t('activity.noActivity')}</p> : (
        <UiTable density="compact" bounded label={t('activity.title')}>
          <UiTableHead><tr><UiTh>{language==='en'?'Activity':language==='ps'?'فعالیت':'فعالیت'}</UiTh><UiTh>{language==='en'?'Reference':language==='ps'?'شمېره':'شماره'}</UiTh><UiTh>{t('invoiceAnalytics.date')}</UiTh></tr></UiTableHead>
          <tbody>{rows.map(({item,Icon,path})=><tr key={`${item.kind}:${item.id}`}>
            <UiTd><Link to={path} className="mb-pro-row-button"><Icon size={15} aria-hidden="true"/>{t(`activity.${item.kind}`)}<ChevronRight size={14} className="rtl:rotate-180" aria-hidden="true"/></Link></UiTd>
            <UiTd><bdi dir="auto" title={item.reference??undefined} className="mb-pro-text">{item.reference??'—'}</bdi></UiTd>
            <UiTd><time dateTime={item.occurredAt} title={formatDashboardDate(item.occurredAt, language, data.period.timeZone, true)} className="mb-pro-number text-xs">{formatDashboardShortDate(item.occurredAt, language, data.period.timeZone, true)}</time></UiTd>
          </tr>)}</tbody>
        </UiTable>
      )}
      {data.restricted && <p className="flex items-center gap-1.5 text-xs text-content-muted"><ShieldAlert size={14} className="shrink-0" aria-hidden="true" />{t('activity.restricted')}</p>}
    </UiPanel>
  )
}
