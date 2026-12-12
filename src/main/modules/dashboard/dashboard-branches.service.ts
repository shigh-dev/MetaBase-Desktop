// src/main/modules/dashboard/dashboard-branches.service.ts

import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardBranchAnalytics, DashboardBranchAnalyticsRow, DashboardBranchMetrics, DashboardContextRequest, DashboardMoney, DashboardCount, DashboardCurrencyAmount } from '../../../shared/contracts/dashboard/dashboard'
import { DASHBOARD_PERMISSIONS } from './dashboard.permissions'
import { authorizeDashboardBranch, requireDashboardActiveBranch, requireDashboardCurrentSession } from './dashboard.scope'
import { resolveDashboardReadAccess, requireUnchangedDashboardReadAccess } from './dashboard.service'
import { resolveDashboardPeriod, DashboardPeriodError } from './dashboard-period'
import { readDashboardNetSales, readDashboardPurchases, readDashboardSalesCount } from './dashboard-commerce.service'
import { readDashboardGrossProfit } from './dashboard-finance.service'

const MAX_BRANCHES = 20

function sameActor(a: AuthorizedFeatureActor, b: AuthorizedFeatureActor): boolean {
  return a.tenantId === b.tenantId && a.userId === b.userId && a.sessionId === b.sessionId &&
    a.membershipId === b.membershipId && a.deviceId === b.deviceId
}

export function sumDashboardBranchMoney(metrics: Iterable<DashboardMoney>): DashboardMoney {
  const totals = new Map<string, { minorUnits: number; amount: bigint }>()
  let failure: DashboardMoney | undefined
  for (const metric of metrics) {
    if (metric.status === 'DENIED') return dashboardDenied()
    if (failure) continue
    if (metric.status !== 'READY') { failure = metric; continue }
    for (const row of metric.value) {
      const previous = totals.get(row.currencyCode)
      if (!Number.isInteger(row.minorUnits) || row.minorUnits < 0 || row.minorUnits > 9 ||
          !/^-?\d+$/.test(row.amountMinor) || (previous && previous.minorUnits !== row.minorUnits)) {
        failure = dashboardUnavailable('INCOMPLETE_SOURCE')
        break
      }
      totals.set(row.currencyCode, { minorUnits: row.minorUnits, amount: (previous?.amount ?? 0n) + BigInt(row.amountMinor) })
    }
  }
  if (failure) return failure
  const values: DashboardCurrencyAmount[] = [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, row]) => ({ currencyCode, minorUnits: row.minorUnits, amountMinor: row.amount.toString() }))
  return dashboardReady(values)
}

export function sumDashboardBranchCounts(metrics: Iterable<DashboardCount>): DashboardCount {
  let total = 0
  let failure: DashboardCount | undefined
  for (const metric of metrics) {
    if (metric.status === 'DENIED') return dashboardDenied()
    if (failure) continue
    if (metric.status !== 'READY') { failure = metric; continue }
    if (!Number.isSafeInteger(metric.value) || metric.value < 0 || !Number.isSafeInteger(total + metric.value)) {
      failure = dashboardUnavailable('INCOMPLETE_SOURCE')
      continue
    }
    total += metric.value
  }
  return failure ?? dashboardReady(total)
}

function* branchMetrics<K extends keyof DashboardBranchMetrics>(rows: readonly DashboardBranchAnalyticsRow[], key: K): Iterable<DashboardBranchMetrics[K]> {
  for (const row of rows) yield row.metrics[key]
}

export function aggregateDashboardBranches(rows: readonly DashboardBranchAnalyticsRow[]): DashboardBranchMetrics {
  if (!rows.length) return { netSales: dashboardDenied(), purchases: dashboardDenied(), grossProfit: dashboardDenied(), salesTransactions: dashboardDenied() }
  return {
    netSales: sumDashboardBranchMoney(branchMetrics(rows, 'netSales')),
    purchases: sumDashboardBranchMoney(branchMetrics(rows, 'purchases')),
    grossProfit: sumDashboardBranchMoney(branchMetrics(rows, 'grossProfit')),
    salesTransactions: sumDashboardBranchCounts(branchMetrics(rows, 'salesTransactions'))
  }
}

async function requireBranchAnalyticsAccess(context: RpcContext, input: DashboardContextRequest, actor: AuthorizedFeatureActor): Promise<void> {
  const granted = await authorizeFeatureOperation(context, DASHBOARD_PERMISSIONS.BRANCH_ANALYTICS_VIEW, {
    scope: 'LEGAL_ENTITY', legalEntityId: input.legalEntityId
  })
  if (!sameActor(actor, granted)) throw new RpcFault('ACCESS_DENIED')
}

export async function readDashboardBranchAnalytics(context: RpcContext, input: DashboardContextRequest): Promise<DashboardBranchAnalytics> {
  const actor = await authorizeDashboardBranch(context, input)
  await requireBranchAnalyticsAccess(context, input, actor)
  const db = await connectDatabase()
  const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId, status: 'ACTIVE' as const, archivedAt: null }
  const { anchor, candidates } = await db.$transaction(async tx => {
    const anchor = await requireDashboardActiveBranch(tx, actor, input)
    const candidates = await tx.branch.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: MAX_BRANCHES + 1 })
    return { anchor, candidates }
  })
  if (candidates.length > MAX_BRANCHES) throw new RpcFault('UNAVAILABLE')
  const allowed: { request: DashboardContextRequest; access: Awaited<ReturnType<typeof resolveDashboardReadAccess>> }[] = []
  for (const candidate of candidates) {
    const request = { ...input, branchId: candidate.id }
    let access
    try { access = await resolveDashboardReadAccess(context, request) }
    catch (error) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') continue
      throw error
    }
    if (!sameActor(actor, access.actor)) throw new RpcFault('ACCESS_DENIED')
    allowed.push({ request, access })
  }
  if (!allowed.some(entry => entry.request.branchId === input.branchId)) throw new RpcFault('ACCESS_DENIED')
  const result = await db.$transaction(async tx => {
    const currentAnchor = await requireDashboardActiveBranch(tx, actor, input)
    if (currentAnchor.timeZone !== anchor.timeZone) throw new RpcFault('CONFLICT')
    const now = new Date()
    let period
    try { period = resolveDashboardPeriod(input.period, currentAnchor.timeZone, now) }
    catch (error) {
      if (error instanceof DashboardPeriodError) throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE')
      throw error
    }
    const date = { gte: new Date(period.fromInclusive), lt: new Date(Math.min(Date.parse(period.toExclusive), now.getTime() + 1)) }
    const current = await tx.branch.findMany({ where, select: { id: true, name: true, code: true }, orderBy: { id: 'asc' }, take: MAX_BRANCHES + 1 })
    if (current.length !== candidates.length || current.some((branch, index) => branch.id !== candidates[index].id)) throw new RpcFault('CONFLICT')
    const byId = new Map(current.map(branch => [branch.id, branch]))
    const rows: DashboardBranchAnalyticsRow[] = []
    for (const { request, access } of allowed) {
      const branch = byId.get(request.branchId)
      if (!branch) throw new RpcFault('ACCESS_DENIED')
      const scope = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId }
      const [netSales, purchases, grossProfit, salesTransactions] = await Promise.all([
        access.salesReturns ? readDashboardNetSales(tx, scope, date) : dashboardDenied(),
        access.purchases ? readDashboardPurchases(tx, scope, date) : dashboardDenied(),
        access.finance && access.salesReturns ? readDashboardGrossProfit(tx, scope, date) : dashboardDenied(),
        access.sales ? readDashboardSalesCount(tx, scope, date) : dashboardDenied()
      ])
      rows.push({ legalEntityId: input.legalEntityId, branchId: branch.id, name: branch.name, code: branch.code,
        metrics: { netSales, purchases, grossProfit, salesTransactions } })
    }
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period, asOfUtc: now.toISOString(), branches: rows, totals: aggregateDashboardBranches(rows) }
  })
  await requireBranchAnalyticsAccess(context, input, actor)
  for (const { request, access } of allowed) await requireUnchangedDashboardReadAccess(context, request, access)
  await db.$transaction(async tx => {
    const currentAnchor = await requireDashboardActiveBranch(tx, actor, input)
    if (currentAnchor.timeZone !== anchor.timeZone) throw new RpcFault('CONFLICT')
    const current = await tx.branch.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: MAX_BRANCHES + 1 })
    if (current.length !== candidates.length || current.some((branch, index) => branch.id !== candidates[index].id)) throw new RpcFault('CONFLICT')
  })
  await requireDashboardCurrentSession(context, actor)
  return result
}
