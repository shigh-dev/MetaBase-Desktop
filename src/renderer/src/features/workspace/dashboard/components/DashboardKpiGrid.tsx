// src/renderer/src/features/workspace/dashboard/components/DashboardKpiGrid.tsx

import { ShoppingBag, TrendingUp, Truck, Wallet, UsersRound, Package, HandCoins, Receipt, ShoppingCart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardSnapshot, DashboardMoney, DashboardMetric, DashboardCount } from '../../../../../../shared/contracts/dashboard/dashboard'
import DashboardInfoCard from '../DashboardInfoCard'
import { formatDashboardAmount, formatDashboardCount, dashboardChangeBasisPoints, formatDashboardChange, formatDashboardDate, dashboardRangeLabel } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

interface Props { readonly snapshot: DashboardSnapshot; readonly language: DashboardLanguage }

export default function DashboardKpiGrid({ snapshot, language }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const { kpis, comparison } = snapshot
  const change = (current: bigint, previous: bigint, label?: string): React.ReactNode => {
    const basisPoints = dashboardChangeBasisPoints(current, previous)
    return <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-content-secondary">
      <span>{label ?? t('comparison.change')}</span>
      <bdi className="font-medium tabular-nums">{basisPoints === null ? t('comparison.noBaseline') : formatDashboardChange(basisPoints, language)}</bdi>
    </div>
  }
  const compareMoney = (current: DashboardMoney, previous: DashboardMoney): React.ReactNode => {
    if (current.status !== 'READY' || previous.status !== 'READY') return <p className="text-xs text-content-muted">{t('comparison.unavailable')}</p>
    const codes = [...new Set([...current.value, ...previous.value].map(row => row.currencyCode))].sort()
    if (!codes.length) return <p className="text-xs text-content-muted">{t('comparison.noBaseline')}</p>
    return <div className="space-y-1.5">{codes.map(code => {
      const a = current.value.find(row => row.currencyCode === code)
      const b = previous.value.find(row => row.currencyCode === code)
      return <div key={code}>{a && b && a.minorUnits !== b.minorUnits
        ? <p className="text-xs text-content-muted"><bdi>{code}</bdi> · {t('comparison.unavailable')}</p>
        : change(BigInt(a?.amountMinor ?? '0'), BigInt(b?.amountMinor ?? '0'), code)}</div>
    })}</div>
  }
  const compareCount = (current: DashboardCount, previous: DashboardCount): React.ReactNode =>
    current.status === 'READY' && previous.status === 'READY'
      ? change(BigInt(current.value), BigInt(previous.value))
      : <p className="text-xs text-content-muted">{t('comparison.unavailable')}</p>
  const compareByKey = (key: string): React.ReactNode => {
    if (!comparison) return null
    switch (key) {
      case 'netSales': return compareMoney(kpis.netSales, comparison.netSales)
      case 'grossProfit': return compareMoney(kpis.grossProfit, comparison.grossProfit)
      case 'purchases': return compareMoney(kpis.purchases, comparison.purchases)
      case 'salesTransactions': return compareCount(kpis.salesTransactions, comparison.salesTransactions)
      case 'totalCustomers': return compareCount(kpis.totalCustomers.status === 'READY' ? { status: 'READY', value: kpis.totalCustomers.value.newInPeriod } : kpis.totalCustomers, comparison.newCustomers)
      default: return null
    }
  }
  const unavailable = (metric: DashboardMetric<unknown>): string => metric.status === 'DENIED' ? t('states.deniedTitle') : metric.status === 'UNAVAILABLE' && metric.reason === 'SOURCE_NOT_VERIFIED' ? t('states.unverified') : t('states.unavailable')
  const money = (metric: DashboardMoney): React.ReactNode => metric.status !== 'READY' ? <span className="text-sm font-medium text-content-muted">{unavailable(metric)}</span> : metric.value.length === 0 ? <bdi>{formatDashboardCount(0, language)}</bdi> : <div className="flex flex-col gap-1">{metric.value.map(row => <bdi key={row.currencyCode}>{formatDashboardAmount(row, language)}</bdi>)}</div>
  const count = (metric: DashboardMetric<number>): React.ReactNode => metric.status === 'READY' ? <bdi>{formatDashboardCount(metric.value, language)}</bdi> : <span className="text-sm font-medium text-content-muted">{unavailable(metric)}</span>
  const customers = kpis.totalCustomers
  const rows = [
    { key: 'netSales', icon: ShoppingBag, value: money(kpis.netSales), period: true },
    { key: 'grossProfit', icon: TrendingUp, value: money(kpis.grossProfit), period: true },
    { key: 'purchases', icon: Truck, value: money(kpis.purchases), period: true },
    { key: 'cashBalance', icon: Wallet, value: money(kpis.cashBalance), period: false },
    { key: 'totalCustomers', icon: UsersRound, value: count(customers.status === 'READY' ? { status: 'READY', value: customers.value.total } : customers), period: false },
    { key: 'inventoryValue', icon: Package, value: money(kpis.inventoryValue), period: false },
    { key: 'receivables', icon: HandCoins, value: money(kpis.receivables), period: false },
    { key: 'payables', icon: Receipt, value: money(kpis.payables), period: false },
    { key: 'salesTransactions', icon: ShoppingCart, value: count(kpis.salesTransactions), period: true }
  ] as const
  const renderCard = (row: (typeof rows)[number], compact=false):React.JSX.Element => <DashboardInfoCard compact={compact} key={row.key} title={t(`kpi.${row.key}`)} icon={row.icon} value={row.value} description={t(`kpi.${row.key}Description`)}>
        {row.key === 'totalCustomers' && customers.status === 'READY' ? <div className="grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs text-content-secondary">
          <div>{t('kpi.activeCustomers')}<strong className="mt-1 block text-sm text-content tabular-nums">{formatDashboardCount(customers.value.active, language)}</strong></div>
          <div>{t('kpi.newCustomers')}<strong className="mt-1 block text-sm text-content tabular-nums">{formatDashboardCount(customers.value.newInPeriod, language)}</strong></div>
        </div> : <span className="inline-flex rounded-md bg-surface-secondary px-2 py-1 text-[11px] text-content-muted">{t(row.period ? 'kpi.periodTotal' : 'kpi.currentValue')}</span>}
        {comparison && (row.period || row.key === 'totalCustomers') && <div className="mt-2 space-y-1 border-t border-line pt-2">
          <p className="text-[11px] text-content-muted">{t(row.key === 'totalCustomers' ? 'comparison.newCustomers' : 'comparison.vsPrevious')}</p>
          {compareByKey(row.key)}
        </div>}
      </DashboardInfoCard>
  return <section aria-label={t('a11y.kpiGrid')} className="space-y-3">
    <h2 className="text-base font-semibold text-content">{t('kpi.title')}</h2>
    {comparison && <div className="space-y-1 text-xs text-content-muted">
      <p>{t('comparison.previousPeriod', { range: dashboardRangeLabel(comparison.previousFromDate, comparison.previousToDate, language) })}</p>
      {comparison.partialDay && <p>{t('comparison.partialPeriod', {
        current: formatDashboardDate(new Date(Date.parse(comparison.currentToExclusive) - 1).toISOString(), language, snapshot.period.timeZone, true),
        previous: formatDashboardDate(new Date(Date.parse(comparison.previousToExclusive) - 1).toISOString(), language, snapshot.period.timeZone, true)
      })}</p>}
    </div>}
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      {rows.slice(0,4).map(row => renderCard(row))}
    </div>
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
      {rows.slice(4).map(row => renderCard(row,true))}
    </div>
    <p className="text-xs text-content-muted">{t('states.multipleCurrencies')}</p>
  </section>
}
