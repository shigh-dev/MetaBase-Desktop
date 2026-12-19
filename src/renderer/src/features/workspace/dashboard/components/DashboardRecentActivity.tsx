// src/renderer/src/features/workspace/dashboard/components/DashboardRecentActivity.tsx
import { Activity, ShoppingCart, Truck, Undo2, HandCoins, Wallet, UserRoundPlus, Package, ChevronRight, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router'
import { UiDataList, UiDataListItem } from '@renderer/components/ui/UiDataList'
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
        <UiDataList>
          {rows.map(({ item, Icon, path }) => (
            <UiDataListItem className="!py-0" key={`${item.kind}:${item.id}`}>
              <Link to={path} className="flex min-w-0 items-center gap-2 rounded-app-md px-1 py-2 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand">
                <span className="grid size-8 shrink-0 place-items-center rounded-app-md bg-brand-soft text-brand"><Icon size={16} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block min-w-0 break-words text-xs font-medium text-content">{t(`activity.${item.kind}`)}</span>
                  {item.reference && <bdi dir="auto" title={item.reference} className="block truncate text-[11px] text-content-muted">{item.reference}</bdi>}
                </span>
                <time dateTime={item.occurredAt} title={formatDashboardDate(item.occurredAt, language, data.period.timeZone, true)} className="max-w-[42%] shrink-0 break-words text-end text-[11px] text-content-secondary tabular-nums">{formatDashboardShortDate(item.occurredAt, language, data.period.timeZone, true)}</time>
                <ChevronRight size={15} className="shrink-0 text-content-muted rtl:rotate-180" aria-hidden="true" />
              </Link>
            </UiDataListItem>
          ))}
        </UiDataList>
      )}
      {data.restricted && <p className="flex items-center gap-1.5 text-xs text-content-muted"><ShieldAlert size={14} className="shrink-0" aria-hidden="true" />{t('activity.restricted')}</p>}
    </UiPanel>
  )
}
