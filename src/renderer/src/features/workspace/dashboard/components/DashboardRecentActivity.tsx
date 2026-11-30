// src/renderer/src/features/workspace/dashboard/components/DashboardRecentActivity.tsx

import { ShoppingCart, Truck, Undo2, HandCoins, Wallet, UserRoundPlus, Package, ScanBarcode, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DashboardActivityResult, DashboardActivityKind } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardDestination } from '../lib/dashboard-destinations'
import { formatDashboardDate } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const icons = { sale: ShoppingCart, salesReturn: Undo2, purchase: Truck, purchaseReturn: Undo2, receipt: HandCoins, payment: Wallet, customerCreated: UserRoundPlus, inventoryMovement: Package, pos: ScanBarcode } satisfies Record<DashboardActivityKind, typeof ShoppingCart>

export default function DashboardRecentActivity({ data, language }: { readonly data: DashboardActivityResult; readonly language: DashboardLanguage }): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  return <section aria-label={t('activity.title')} className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5"><h2 className="font-semibold text-content">{t('activity.title')}</h2><p className="mb-3 mt-1 text-xs text-content-muted">{t('activity.scopeDescription')}</p>
    {data.items.length === 0 ? <p className="py-4 text-sm text-content-secondary">{t('activity.noActivity')}</p> : <div className="divide-y divide-line">{data.items.map(item => {
      const Icon = icons[item.kind]
      const path = dashboardDestination(item.destination)
      if (!path || !Icon) return null
      return <Link key={`${item.kind}:${item.id}`} to={path} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-3 hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-secondary text-content-secondary"><Icon size={17} aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-content">{t(`activity.${item.kind}`)}</span>{item.reference && <span dir="auto" className="block truncate text-xs text-content-muted">{item.reference}</span>}</span><time dateTime={item.occurredAt} className="max-w-[45%] text-end text-xs text-content-secondary">{formatDashboardDate(item.occurredAt, language, data.period.timeZone, true)}</time><ChevronRight size={15} className="shrink-0 text-content-muted rtl:rotate-180" aria-hidden="true" /></Link>
    })}</div>}
    {data.restricted && <p className="mt-3 text-xs text-content-muted">{t('activity.restricted')}</p>}
  </section>
}
