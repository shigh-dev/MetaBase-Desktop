// src/renderer/src/features/workspace/dashboard/components/DashboardQuickActions.tsx

import { ShoppingCart, Truck, PackagePlus, UserRoundPlus, Wallet, HandCoins, ScanBarcode, Warehouse, ChartNoAxesCombined } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DashboardAction, DashboardActionKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'

const icons = { newSale: ShoppingCart, newPurchase: Truck, newProduct: PackagePlus, newCustomer: UserRoundPlus, receivePayment: HandCoins, makePayment: Wallet, pos: ScanBarcode, inventory: Warehouse, reports: ChartNoAxesCombined } satisfies Record<DashboardActionKind, typeof ShoppingCart>

export default function DashboardQuickActions({ actions }: { readonly actions: readonly DashboardAction[] }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  return <section aria-label={t('quickActions.title')} className="rounded-2xl border border-line bg-surface p-4 sm:p-5"><h2 className="mb-3 font-semibold text-content">{t('quickActions.title')}</h2>
    {actions.length === 0 ? <p className="text-sm text-content-muted">{t('quickActions.noActions')}</p> : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{actions.map(action => {
      const Icon = icons[action.kind]
      const path = dashboardDestination(action.destination)
      if (!path || !Icon) return null
      return <Link key={action.kind} to={path} className="flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-line px-2 py-3 text-center text-xs font-medium text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"><Icon size={20} className="text-content-secondary" aria-hidden="true" /><span>{t(`quickActions.${action.kind}`)}</span></Link>
    })}</div>}
  </section>
}
