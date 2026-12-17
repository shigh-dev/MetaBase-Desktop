// src/renderer/src/features/workspace/dashboard/components/DashboardQuickActions.tsx

import { ShoppingCart, Truck, PackagePlus, UserRoundPlus, Wallet, HandCoins, Warehouse } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DashboardAction, DashboardActionKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'

const icons: Partial<Record<DashboardActionKind, typeof ShoppingCart>> = { newSale: ShoppingCart, newPurchase: Truck, newProduct: PackagePlus, newCustomer: UserRoundPlus, receivePayment: HandCoins, makePayment: Wallet, inventory: Warehouse } satisfies Partial<Record<DashboardActionKind, typeof ShoppingCart>>

export default function DashboardQuickActions({ actions }: { readonly actions: readonly DashboardAction[] }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const visibleActions = actions.flatMap(action => {
    const Icon = icons[action.kind]
    const path = dashboardDestination(action.destination)
    return Icon && path ? [{ action, Icon, path }] : []
  })
  return <section aria-label={t('quickActions.title')} className="mb-panel flex min-w-0 flex-wrap items-center gap-2.5 p-2.5"><h2 className="text-xs font-semibold text-content-secondary">{t('quickActions.title')}</h2>
    {visibleActions.length === 0 ? <p className="text-sm text-content-muted">{t('quickActions.noActions')}</p> : <div className="flex min-w-0 flex-wrap gap-2">{visibleActions.map(({ action, Icon, path }) => {
      return <Link key={action.kind} to={path} className={`flex min-h-9 min-w-0 items-center justify-center gap-2 rounded-app-md border px-3 py-2 text-start text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand ${action.kind==='newSale'?'border-transparent bg-brand text-on-brand hover:bg-brand-hover':'border-line bg-surface text-content hover:bg-surface-hover'}`}><Icon size={17} className={action.kind==='newSale'?'text-on-brand':'text-brand'} aria-hidden="true" /><span>{t(`quickActions.${action.kind}`)}</span></Link>
    })}</div>}
  </section>
}
