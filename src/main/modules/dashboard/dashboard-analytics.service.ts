// src/main/modules/dashboard/dashboard-analytics.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardAnalytics, DashboardContextRequest, DashboardMetric, DashboardRankedAmount, DashboardResolvedPeriod, DashboardTrendPoint, DashboardMoney } from '../../../shared/contracts/dashboard/dashboard'
import { resolveDashboardReadAccess, requireUnchangedDashboardReadAccess } from './dashboard.service'
import { requireDashboardActiveBranch } from './dashboard.scope'
import { DashboardPeriodError, resolveDashboardPeriod } from './dashboard-period'
import { readDashboardNetSales, readDashboardPurchases, addDashboardAmount, dashboardMoneyFromAmounts } from './dashboard-commerce.service'
import type { DashboardReadScope, DashboardReadPeriod } from './dashboard-commerce.service'
import { readDashboardGrossProfit } from './dashboard-finance.service'
import { readDashboardNewCustomerTrend } from './dashboard-customers.service'

const DAY = 86_400_000
const MAX_GROUPS = 5000
const MAX_CURRENCIES = 20

type RankedRow = { id: string; name: string; currencyCode: string; amount: bigint }

async function rank(tx: Prisma.TransactionClient, rows: readonly RankedRow[], limit: number): Promise<DashboardMetric<readonly DashboardRankedAmount[]>> {
  const codes = [...new Set(rows.map(row => row.currencyCode))].sort()
  if (codes.length > MAX_CURRENCIES) return dashboardUnavailable('UNSUPPORTED_SCOPE')
  if (codes.length === 0) return dashboardReady([])
  const currencies = await tx.currency.findMany({ where: { code: { in: codes } }, select: { code: true, minorUnits: true } })
  const output: DashboardRankedAmount[] = []
  for (const code of codes) {
    const minorUnits = currencies.find(currency => currency.code === code)?.minorUnits
    if (minorUnits === undefined || !Number.isInteger(minorUnits) || minorUnits < 0 || minorUnits > 9) return dashboardUnavailable('INCOMPLETE_SOURCE')
    const sorted = rows.filter(row => row.currencyCode === code && row.amount > 0n)
      .sort((a, b) => a.amount === b.amount ? a.id.localeCompare(b.id) : a.amount > b.amount ? -1 : 1).slice(0, limit)
    for (const row of sorted) output.push({ id: row.id, name: row.name, currencyCode: code, minorUnits, amountMinor: row.amount.toString() })
  }
  return dashboardReady(output)
}

async function readTopProducts(tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod, verified: DashboardMoney): Promise<DashboardMetric<readonly DashboardRankedAmount[]>> {
  if (verified.status !== 'READY') return verified
  const [sold, returned] = await Promise.all([
    tx.salesInvoiceLine.groupBy({ by: ['productId', 'currencyCode'], where: { ...scope, status: 'POSTED', invoice: { ...scope, status: 'POSTED', accountingDate: period } },
      _sum: { taxableAmountMinor: true }, orderBy: [{ productId: 'asc' }, { currencyCode: 'asc' }], take: MAX_GROUPS + 1 }),
    tx.salesReturnLine.groupBy({ by: ['productId', 'currencyCode'], where: { ...scope, status: 'POSTED', salesReturn: { ...scope, status: 'POSTED', accountingDate: period } },
      _sum: { taxableAmountMinor: true }, orderBy: [{ productId: 'asc' }, { currencyCode: 'asc' }], take: MAX_GROUPS + 1 })
  ])
  if (sold.length > MAX_GROUPS || returned.length > MAX_GROUPS) return dashboardUnavailable('UNSUPPORTED_SCOPE')
  const amounts = new Map<string, { id: string; currencyCode: string; amount: bigint }>()
  for (const [sign, rows] of [[1n, sold], [-1n, returned]] as const) {
    for (const row of rows) {
      const key = JSON.stringify([row.productId, row.currencyCode])
      amounts.set(key, { id: row.productId, currencyCode: row.currencyCode, amount: (amounts.get(key)?.amount ?? 0n) + sign * (row._sum.taxableAmountMinor ?? 0n) })
    }
  }
  const totals = new Map<string, bigint>()
  for (const row of amounts.values()) totals.set(row.currencyCode, (totals.get(row.currencyCode) ?? 0n) + row.amount)
  if (verified.value.some(row => totals.get(row.currencyCode) !== BigInt(row.amountMinor)) || totals.size !== verified.value.length) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const ranked = await rank(tx, [...amounts.values()].map(row => ({ ...row, name: '' })), 5)
  if (ranked.status !== 'READY') return ranked
  if (!ranked.value.length) return ranked
  const products = await tx.product.findMany({ where: { tenantId: scope.tenantId, id: { in: [...new Set(ranked.value.map(row => row.id))] } }, select: { id: true, name: true } })
  const names = new Map(products.map(product => [product.id, product.name]))
  if (ranked.value.some(row => !names.has(row.id))) return dashboardUnavailable('INCOMPLETE_SOURCE')
  return dashboardReady(ranked.value.map(row => ({ ...row, name: names.get(row.id)! })))
}

async function readPaymentMethods(tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod): Promise<DashboardMetric<readonly DashboardRankedAmount[]>> {
  const receiptScope = { ...scope, status: 'POSTED' as const, direction: 'RECEIPT' as const, OR: [{source:'SALES_INVOICE' as const,sourceDocumentType:'SALES_INVOICE'},{source:'SYSTEM' as const,sourceDocumentType:'CUSTOMER_ACCOUNT'}] }
  const where = { ...receiptScope, postedAt: period }
  if (await tx.payment.findFirst({ where: { ...receiptScope, postedAt: null }, select: { id: true } })) return dashboardUnavailable('INCOMPLETE_SOURCE')
  if (await tx.payment.findFirst({ where: { ...where, OR: [{ postedById: null }, { amountMinor: { lte: 0n } }] }, select: { id: true } })) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const rows = await tx.payment.groupBy({ by: ['paymentMethodId', 'currencyCode'], where, _sum: { amountMinor: true },
    orderBy: [{ paymentMethodId: 'asc' }, { currencyCode: 'asc' }], take: MAX_GROUPS + 1 })
  if (rows.length > MAX_GROUPS) return dashboardUnavailable('UNSUPPORTED_SCOPE')
  const ranked = await rank(tx, rows.map(row => ({ id: row.paymentMethodId, currencyCode: row.currencyCode, amount: row._sum.amountMinor ?? 0n, name: '' })), 8)
  if (ranked.status !== 'READY') return ranked
  if (!ranked.value.length) return ranked
  const methods = await tx.paymentMethod.findMany({ where: { tenantId: scope.tenantId, id: { in: [...new Set(ranked.value.map(row => row.id))] } }, select: { id: true, name: true } })
  const names = new Map(methods.map(method => [method.id, method.name]))
  if (ranked.value.some(row => !names.has(row.id))) return dashboardUnavailable('INCOMPLETE_SOURCE')
  return dashboardReady(ranked.value.map(row => ({ ...row, name: names.get(row.id)! })))
}

export function dashboardTrendRanges(period: DashboardResolvedPeriod): readonly { fromDate: string; toDate: string }[] {
  const first = Date.parse(period.fromDate), last = Date.parse(period.toDate)
  const days = Math.round((last - first) / DAY) + 1
  const step = Math.max(1, Math.ceil(days / 8))
  const ranges: { fromDate: string; toDate: string }[] = []
  for (let offset = 0; offset < days; offset += step) {
    ranges.push({ fromDate: new Date(first + offset * DAY).toISOString().slice(0, 10),
      toDate: new Date(first + Math.min(days - 1, offset + step - 1) * DAY).toISOString().slice(0, 10) })
  }
  return ranges
}

export async function readDashboardAnalytics(context: RpcContext, input: DashboardContextRequest): Promise<DashboardAnalytics> {
  const access = await resolveDashboardReadAccess(context, input)
  const { actor } = access
  const db = await connectDatabase()
  const result = await db.$transaction(async tx => {
    const branch = await requireDashboardActiveBranch(tx, actor, input)
    const now = new Date()
    let resolved: DashboardResolvedPeriod
    try { resolved = resolveDashboardPeriod(input.period, branch.timeZone, now) }
    catch (error) {
      if (error instanceof DashboardPeriodError) throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE')
      throw error
    }
    const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
    const toReadPeriod = (value: DashboardResolvedPeriod): DashboardReadPeriod => ({ gte: new Date(value.fromInclusive), lt: new Date(Math.min(Date.parse(value.toExclusive), now.getTime() + 1)) })
    const period = toReadPeriod(resolved)
    const trend: DashboardTrendPoint[] = []
    const ranges = dashboardTrendRanges(resolved)
    const buckets = ranges.map(range => toReadPeriod(resolveDashboardPeriod({ kind: 'CUSTOM', ...range }, branch.timeZone, now)))
    const customerCounts = access.customers ? await readDashboardNewCustomerTrend(tx, actor.tenantId, buckets, access.sensitive) : []
    for (const [index, range] of ranges.entries()) {
      const bucket = buckets[index]
      const [sales, purchases, profit] = await Promise.all([
        access.salesReturns ? readDashboardNetSales(tx, scope, bucket) : dashboardDenied(),
        access.purchases ? readDashboardPurchases(tx, scope, bucket) : dashboardDenied(),
        access.finance && access.salesReturns ? readDashboardGrossProfit(tx, scope, bucket) : dashboardDenied()
      ])
      trend.push({ ...range, sales, purchases, profit, customers: access.customers ? dashboardReady(customerCounts[index]) : dashboardDenied() })
    }
    const [topProducts, paymentMethods] = await Promise.all([
      access.products ? (async () => {
        const covered = buckets.length > 0 && buckets[0].gte.getTime() === period.gte.getTime() &&
          buckets[buckets.length - 1].lt.getTime() === period.lt.getTime() &&
          buckets.every((bucket, index) => bucket.gte <= bucket.lt && (index === 0 || buckets[index - 1].lt.getTime() === bucket.gte.getTime()))
        let verified: DashboardMoney
        if (covered && trend.every(point => point.sales.status === 'READY')) {
          const amounts = new Map<string, bigint>()
          for (const point of trend) {
            if (point.sales.status === 'READY') for (const row of point.sales.value) addDashboardAmount(amounts, row.currencyCode, BigInt(row.amountMinor))
          }
          verified = await dashboardMoneyFromAmounts(tx, amounts)
        } else verified = await readDashboardNetSales(tx, scope, period)
        return readTopProducts(tx, scope, period, verified)
      })() : dashboardDenied(),
      access.paymentMethods ? readPaymentMethods(tx, scope, period) : dashboardDenied()
    ])
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period: resolved, asOfUtc: now.toISOString(), trend, topProducts, paymentMethods }
  })
  await requireUnchangedDashboardReadAccess(context, input, access)
  return result
}
