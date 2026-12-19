// src/renderer/src/features/workspace/dashboard/components/DashboardQuickActions.tsx
import { ShoppingCart, Truck, PackagePlus, UserRoundPlus, Wallet, HandCoins, Warehouse } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DashboardAction, DashboardActionKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'

const icons: Partial<Record<DashboardActionKind, typeof ShoppingCart>> = {
  newSale: ShoppingCart, newPurchase: Truck, newProduct: PackagePlus,
  newCustomer: UserRoundPlus, receivePayment: HandCoins, makePayment: Wallet, inventory: Warehouse
}

export default function DashboardQuickActions({ actions }: { readonly actions: readonly DashboardAction[] }): React.JSX.Element | null {
  const { t } = useTranslation('dashboard')
  const visibleActions = actions.flatMap(action => {
    const Icon = icons[action.kind]
    const path = dashboardDestination(action.destination)
    return Icon && path ? [{ action, Icon, path }] : []
  })
  const receipt = visibleActions.find(item => item.action.kind === 'receivePayment')
  const payment = visibleActions.find(item => item.action.kind === 'makePayment')
  const mergePayments = receipt !== undefined && payment !== undefined && receipt.path === payment.path
  const rows = mergePayments ? visibleActions.filter(item => item.action.kind !== 'makePayment') : visibleActions
  if (rows.length === 0) return null

  return (
    <section aria-label={t('quickActions.title')} className="mb-panel min-w-0 p-2.5">
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,5.65rem),1fr))] gap-1.5">
        {rows.map(({ action, Icon, path }) => {
          const merged = mergePayments && action.kind === 'receivePayment'
          const label = t(merged ? 'quickActions.payments' : `quickActions.${action.kind}`)
          const ActionIcon = merged ? Wallet : Icon
          const primary = action.kind === 'newSale'
          return (
            <Link key={action.kind} to={path} title={label} className={`group flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-app-md px-1.5 py-2 text-center text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none ${primary ? 'bg-brand-soft text-brand hover:bg-surface-hover' : 'text-content-secondary hover:bg-surface-hover hover:text-content'}`}>
              <ActionIcon size={22} className={primary ? 'text-brand' : 'text-content-secondary'} aria-hidden="true" />
              <span className="min-w-0 break-words">{label}</span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
