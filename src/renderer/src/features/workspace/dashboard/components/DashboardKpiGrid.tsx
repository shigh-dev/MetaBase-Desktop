// src/renderer/src/features/workspace/dashboard/components/DashboardKpiGrid.tsx
import {
  AlertCircle,
  Clock3,
  Info,
  ShoppingBag,
  TrendingUp,
  Truck,
  Wallet,
  UsersRound,
  Package,
  HandCoins,
  Receipt,
  ShoppingCart,
  ShieldAlert
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  DashboardSnapshot,
  DashboardMoney,
  DashboardMetric,
  DashboardCount
} from '../../../../../../shared/contracts/dashboard/dashboard'
import DashboardInfoCard from '../DashboardInfoCard'
import {
  formatDashboardAmount,
  formatDashboardCount,
  dashboardChangeBasisPoints,
  formatDashboardChange,
  formatDashboardDate,
  dashboardRangeLabel
} from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

interface Props {
  readonly snapshot: DashboardSnapshot
  readonly language: DashboardLanguage
}

export default function DashboardKpiGrid({ snapshot, language }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const { kpis, comparison } = snapshot
  const comparisonLabel = (key: string): string =>
    t(key === 'totalCustomers' ? 'comparison.newCustomers' : 'comparison.vsPrevious')

  const change = (current: bigint, previous: bigint, label: string): React.ReactNode => {
    const basisPoints = dashboardChangeBasisPoints(current, previous)
    const value =
      basisPoints === null
        ? t('comparison.noBaseline')
        : formatDashboardChange(basisPoints, language)
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[11px] text-content-secondary">
        <span className="min-w-0 break-words">{label}</span>
        {basisPoints === null ? (
          <span className="text-content-muted">{value}</span>
        ) : (
          <bdi className="rounded-app-sm bg-surface-secondary px-1.5 py-0.5 font-medium text-content tabular-nums">
            {value}
          </bdi>
        )}
      </div>
    )
  }

  const compareMoney = (current: DashboardMoney, previous: DashboardMoney): React.ReactNode => {
    if (current.status !== 'READY' || previous.status !== 'READY')
      return <span className="text-[11px] text-content-muted">{t('comparison.unavailable')}</span>
    const currentByCode = new Map(
      [...current.value].reverse().map((row) => [row.currencyCode, row] as const)
    )
    const previousByCode = new Map(
      [...previous.value].reverse().map((row) => [row.currencyCode, row] as const)
    )
    const codes = [...new Set([...currentByCode.keys(), ...previousByCode.keys()])].sort()
    if (!codes.length)
      return <span className="text-[11px] text-content-muted">{t('comparison.noBaseline')}</span>
    return (
      <div className="space-y-1">
        {codes.map((code) => {
          const a = currentByCode.get(code)
          const b = previousByCode.get(code)
          return (
            <div key={code}>
              {a && b && a.minorUnits !== b.minorUnits ? (
                <span className="text-[11px] text-content-muted">
                  <bdi>{code}</bdi> · {t('comparison.unavailable')}
                </span>
              ) : (
                change(BigInt(a?.amountMinor ?? '0'), BigInt(b?.amountMinor ?? '0'), code)
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const compareCount = (
    current: DashboardCount,
    previous: DashboardCount,
    label: string
  ): React.ReactNode =>
    current.status === 'READY' && previous.status === 'READY' ? (
      change(BigInt(current.value), BigInt(previous.value), label)
    ) : (
      <span className="text-[11px] text-content-muted">{t('comparison.unavailable')}</span>
    )
  const customers = kpis.totalCustomers
  const compareByKey = (key: string): React.ReactNode => {
    if (!comparison) return null
    switch (key) {
      case 'netSales':
        return compareMoney(kpis.netSales, comparison.netSales)
      case 'grossProfit':
        return compareMoney(kpis.grossProfit, comparison.grossProfit)
      case 'purchases':
        return compareMoney(kpis.purchases, comparison.purchases)
      case 'salesTransactions':
        return compareCount(
          kpis.salesTransactions,
          comparison.salesTransactions,
          t('comparison.change')
        )
      case 'totalCustomers':
        return compareCount(
          customers.status === 'READY'
            ? { status: 'READY', value: customers.value.newInPeriod }
            : customers,
          comparison.newCustomers,
          t('kpi.newCustomers')
        )
      default:
        return null
    }
  }

  const unavailable = (metric: DashboardMetric<unknown>): React.ReactNode => {
    const denied = metric.status === 'DENIED'
    const label = t(
      denied
        ? 'states.deniedTitle'
        : metric.status === 'UNAVAILABLE' && metric.reason === 'SOURCE_NOT_VERIFIED'
          ? 'states.unverified'
          : 'states.unavailable'
    )
    const Icon = denied ? ShieldAlert : AlertCircle
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-content-muted">
        <Icon size={15} className="shrink-0" aria-hidden="true" />
        <span className="break-words">{label}</span>
      </span>
    )
  }
  const money = (metric: DashboardMoney): React.ReactNode =>
    metric.status !== 'READY' ? (
      unavailable(metric)
    ) : metric.value.length === 0 ? (
      <bdi>{formatDashboardCount(0, language)}</bdi>
    ) : (
      <div className="flex min-w-0 flex-col gap-0.5">
        {metric.value.map((row) => (
          <bdi
            key={row.currencyCode}
            className="block min-w-0 whitespace-normal [overflow-wrap:anywhere] tabular-nums"
            title={formatDashboardAmount(row, language)}
          >
            {formatDashboardAmount(row, language)}
          </bdi>
        ))}
      </div>
    )
  const count = (metric: DashboardMetric<number>): React.ReactNode =>
    metric.status === 'READY' ? (
      <bdi>{formatDashboardCount(metric.value, language)}</bdi>
    ) : (
      unavailable(metric)
    )
  const rows = [
    { key: 'netSales', icon: ShoppingBag, value: money(kpis.netSales), period: true },
    { key: 'grossProfit', icon: TrendingUp, value: money(kpis.grossProfit), period: true },
    { key: 'purchases', icon: Truck, value: money(kpis.purchases), period: true },
    { key: 'cashBalance', icon: Wallet, value: money(kpis.cashBalance), period: false },
    {
      key: 'totalCustomers',
      icon: UsersRound,
      value: count(
        customers.status === 'READY' ? { status: 'READY', value: customers.value.total } : customers
      ),
      period: false
    },
    { key: 'inventoryValue', icon: Package, value: money(kpis.inventoryValue), period: false },
    { key: 'receivables', icon: HandCoins, value: money(kpis.receivables), period: false },
    { key: 'payables', icon: Receipt, value: money(kpis.payables), period: false },
    {
      key: 'salesTransactions',
      icon: ShoppingCart,
      value: count(kpis.salesTransactions),
      period: true
    }
  ] as const

  const renderCard = (row: (typeof rows)[number], compact = false): React.JSX.Element => {
    const title = t(`kpi.${row.key}`)
    const hasComparison = comparison !== null && (row.period || row.key === 'totalCustomers')
    const customerDetails = row.key === 'totalCustomers' && customers.status === 'READY'
    const description = [
      t(`kpi.${row.key}Description`),
      t(row.period ? 'kpi.periodTotal' : 'kpi.currentValue'),
      hasComparison ? comparisonLabel(row.key) : ''
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <DashboardInfoCard
        key={row.key}
        compact={compact}
        title={title}
        icon={row.icon}
        value={row.value}
        description={description}
        detailsLabel={t('a11y.metricInfo', { name: title })}
      >
        {(customerDetails || hasComparison) && (
          <div className="space-y-1.5 border-t border-line pt-1.5">
            {row.key === 'totalCustomers' && customers.status === 'READY' && (
              <div className="grid min-w-0 grid-cols-2 gap-2 text-[11px] text-content-secondary">
                <div className="min-w-0 break-words">
                  {t('kpi.activeCustomers')}
                  <bdi className="block font-semibold text-content tabular-nums">
                    {formatDashboardCount(customers.value.active, language)}
                  </bdi>
                </div>
                <div className="min-w-0 break-words">
                  {t('kpi.newCustomers')}
                  <bdi className="block font-semibold text-content tabular-nums">
                    {formatDashboardCount(customers.value.newInPeriod, language)}
                  </bdi>
                </div>
              </div>
            )}
            {hasComparison && (
              <div aria-label={comparisonLabel(row.key)} title={comparisonLabel(row.key)}>
                {compareByKey(row.key)}
              </div>
            )}
          </div>
        )}
      </DashboardInfoCard>
    )
  }

  return (
    <section aria-label={t('a11y.kpiGrid')} className="min-w-0 space-y-2.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-content">{t('kpi.title')}</h2>
        <details className="group relative">
          <summary className="flex min-h-7 cursor-pointer list-none items-center gap-1.5 rounded-app-sm px-1.5 text-xs text-content-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
            {comparison ? (
              <Clock3 size={14} aria-hidden="true" />
            ) : (
              <Info size={14} aria-hidden="true" />
            )}
            {t(comparison ? 'comparison.vsPrevious' : 'kpi.details')}
          </summary>
          <div className="absolute end-0 z-30 mt-1 hidden group-open:block w-72 max-w-[80vw] space-y-2 rounded-app-md border border-line bg-surface p-3 text-xs leading-5 text-content-secondary shadow-app-md">
            {comparison && (
              <p>
                {t('comparison.previousPeriod', {
                  range: dashboardRangeLabel(
                    comparison.previousFromDate,
                    comparison.previousToDate,
                    language
                  )
                })}
              </p>
            )}
            {comparison?.partialDay && (
              <p>
                {t('comparison.partialPeriod', {
                  current: formatDashboardDate(
                    new Date(Date.parse(comparison.currentToExclusive) - 1).toISOString(),
                    language,
                    snapshot.period.timeZone,
                    true
                  ),
                  previous: formatDashboardDate(
                    new Date(Date.parse(comparison.previousToExclusive) - 1).toISOString(),
                    language,
                    snapshot.period.timeZone,
                    true
                  )
                })}
              </p>
            )}
            <p>{t('states.multipleCurrencies')}</p>
          </div>
        </details>
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2.5">
        {rows.slice(0, 4).map((row) => renderCard(row))}
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2.5">
        {rows.slice(4).map((row) => renderCard(row, true))}
      </div>
    </section>
  )
}
