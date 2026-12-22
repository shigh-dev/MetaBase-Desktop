// src/main/modules/dashboard/dashboard-alerts.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { effectiveStockMinimum, stockLevel } from '../../../shared/contracts/product-center'
import { readProductStock } from '../inventory/inventory.product-stock.read'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { dashboardReady, dashboardDenied, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardAlert, DashboardAlertsResult, DashboardContextRequest, DashboardCount, DashboardAlertConfiguration } from '../../../shared/contracts/dashboard/dashboard'
import { requireDashboardActiveBranch, requireDashboardCurrentSession } from './dashboard.scope'
import { resolveDashboardPeriod, DashboardPeriodError } from './dashboard-period'
import { resolveDashboardOperationsAccess, requireUnchangedOperationsAccess } from './dashboard-operations.access'
import type { DashboardReadScope } from './dashboard-commerce.service'
import { scanDashboardInvoiceBalances } from './dashboard-invoice-balances.service'
import { canConfigureDashboardAlerts, readDashboardAlertConfiguration } from './dashboard-alert-settings.service'

async function overdue(tx: Prisma.TransactionClient, actor: AuthorizedFeatureActor, scope: DashboardReadScope, cutoff: Date, sales: boolean): Promise<DashboardCount> {
  const result = await scanDashboardInvoiceBalances(tx, actor, scope, sales ? 'receivables' : 'payables', cutoff)
  if (result.status !== 'READY') return result
  return dashboardReady(result.value.outstandingCount)
}

const DAY_MS = 86_400_000
const MAX_BALANCE_ROWS = 10_000

async function stockAlerts(tx: Prisma.TransactionClient, scope: DashboardReadScope, now: Date, tracking: boolean, config: DashboardAlertConfiguration | null): Promise<{ out: DashboardCount; low: DashboardCount; expired: DashboardCount; expiring: DashboardCount; nextRefreshAtUtc: string | null }> {
  const where = { ...scope, product: { status: 'ACTIVE' as const, trackInventory: true, isSellable: true }, variant: { status: 'ACTIVE' as const, isSellable: true } }
  let out: DashboardCount = dashboardUnavailable('INCOMPLETE_SOURCE')
  let low: DashboardCount = dashboardUnavailable('INCOMPLETE_SOURCE')
  const rows = await tx.stockBalance.findMany({ where, take: MAX_BALANCE_ROWS + 1, orderBy: { id: 'asc' }, select: {
    productId: true, product: { select: { id: true, baseUnitId: true, minimumStockQuantityScaled: true, minimumStockQuantityScale: true } }
  } })
  if (rows.length > MAX_BALANCE_ROWS) {
    out = low = dashboardUnavailable('UNSUPPORTED_SCOPE')
  } else {
    const products = [...new Map(rows.map(row => [row.productId, row.product])).values()]
    let outCount = 0, lowCount = 0, incomplete = false
    // Same scoped balance interpretation as the product center; no variant-level
    // double-counting and no floating-point conversion of quantity.
    for (let offset = 0; offset < products.length; offset += 200) {
      const batch = products.slice(offset, offset + 200)
      const stock = await readProductStock(tx, scope, batch)
      for (const product of batch) {
        const minimum = product.minimumStockQuantityScaled !== null && product.minimumStockQuantityScale !== null
          ? { amount: product.minimumStockQuantityScaled.toString(), scale: product.minimumStockQuantityScale } : null
        const level = stockLevel(stock.get(product.id)!.summary, effectiveStockMinimum(minimum, config?.lowStockUnits))
        if (level === 'REVIEW' || level === 'UNREGISTERED') incomplete = true
        else if (level === 'OUT') outCount++
        else if (level === 'LOW') lowCount++
      }
    }
    if (!incomplete) {
      out = dashboardReady(outCount)
      low = dashboardReady(lowCount)
    }
  }
  let expired: DashboardCount = dashboardDenied()
  let expiring: DashboardCount = dashboardDenied()
  let nextRefreshAtUtc: string | null = null
  if (tracking) {
    const days = config?.expiryWarningDays ?? null
    expiring = days === null ? dashboardUnavailable('CONFIGURATION_REQUIRED') : dashboardUnavailable('INCOMPLETE_SOURCE')
    const incomplete = await tx.stockBalance.findFirst({ select: { id: true }, where: { ...scope, lotId: { not: null }, status: { not: 'CURRENT' } } })
    if (incomplete) {
      expired = dashboardUnavailable('INCOMPLETE_SOURCE')
    } else {
      const lotWhere = { tenantId: scope.tenantId, stockBalances: { some: { ...scope, status: 'CURRENT' as const, onHandQuantityScaled: { gt: 0n } } } }
      const [count, nextLot] = await Promise.all([
        tx.stockLot.count({ where: { ...lotWhere, expiresOn: { lte: now } } }),
        tx.stockLot.findFirst({ where: { ...lotWhere, expiresOn: { gt: now } }, orderBy: { expiresOn: 'asc' }, select: { expiresOn: true } })
      ])
      expired = dashboardReady(count)
      let next = nextLot?.expiresOn?.getTime() ?? Infinity
      if (days !== null) {
        const horizon = new Date(now.getTime() + days * DAY_MS)
        const [soon, nextBeyond] = await Promise.all([
          tx.stockLot.count({ where: { ...lotWhere, expiresOn: { gt: now, lte: horizon } } }),
          tx.stockLot.findFirst({ where: { ...lotWhere, expiresOn: { gt: horizon } }, orderBy: { expiresOn: 'asc' }, select: { expiresOn: true } })
        ])
        expiring = dashboardReady(soon)
        if (nextBeyond?.expiresOn) next = Math.min(next, nextBeyond.expiresOn.getTime() - days * DAY_MS)
      }
      nextRefreshAtUtc = Number.isFinite(next) ? new Date(next).toISOString() : null
    }
  }
  return { out, low, expired, expiring, nextRefreshAtUtc }
}

export async function readDashboardAlerts(context: RpcContext, input: DashboardContextRequest): Promise<DashboardAlertsResult> {
  const access = await resolveDashboardOperationsAccess(context, input)
  const mayConfigure = await canConfigureDashboardAlerts(context, access.actor)
  const db = await connectDatabase()
  const result = await db.$transaction(async tx => {
    const activeBranch = await requireDashboardActiveBranch(tx, access.actor, input)
    const now = new Date()
    let period, today
    try { period = resolveDashboardPeriod(input.period, activeBranch.timeZone, now); today = resolveDashboardPeriod({ kind: 'TODAY' }, activeBranch.timeZone, now) }
    catch (error) { if (error instanceof DashboardPeriodError) throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE'); throw error }
    const scope = { tenantId: access.actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
    const configuration = access.balances || mayConfigure ? await readDashboardAlertConfiguration(tx, scope) : null
    const stock = access.balances ? await stockAlerts(tx, scope, now, access.tracking, configuration) : { out: dashboardDenied(), low: dashboardDenied(), expired: dashboardDenied(), expiring: dashboardDenied(), nextRefreshAtUtc: null }
    const receivables = access.finance && access.salesReturns && access.receipts ? await overdue(tx, access.actor, scope, new Date(today.fromInclusive), true) : dashboardDenied()
    const payables = access.finance && access.purchases && access.disbursements ? await overdue(tx, access.actor, scope, new Date(today.fromInclusive), false) : dashboardDenied()
    let incompleteDocuments: DashboardCount = dashboardDenied()
    let pendingApproval: DashboardCount = dashboardDenied()
    if (access.sales && access.purchases) {
      const status = { in: ['DRAFT', 'PENDING_APPROVAL'] as ('DRAFT' | 'PENDING_APPROVAL')[] }
      const [sales, purchases] = await Promise.all([
        tx.salesInvoice.groupBy({ by: ['status'], where: { ...scope, status }, _count: { _all: true } }),
        tx.purchaseInvoice.groupBy({ by: ['status'], where: { ...scope, status }, _count: { _all: true } })
      ])
      const total = (key: 'DRAFT' | 'PENDING_APPROVAL'): number =>
        (sales.find(row => row.status === key)?._count._all ?? 0) + (purchases.find(row => row.status === key)?._count._all ?? 0)
      incompleteDocuments = dashboardReady(total('DRAFT'))
      pendingApproval = dashboardReady(total('PENDING_APPROVAL'))
    }
    const alerts: DashboardAlert[] = [
      { kind: 'outOfStock', count: stock.out, destination: 'inventory' },
      { kind: 'lowStock', count: stock.low, destination: 'inventory' },
      { kind: 'expired', count: stock.expired, destination: 'inventory' },
      { kind: 'expiringSoon', count: stock.expiring, destination: 'inventory' },
      { kind: 'overdueReceivables', count: receivables, destination: 'sales' },
      { kind: 'overduePayables', count: payables, destination: 'purchasing' },
      { kind: 'incompleteDocuments', count: incompleteDocuments },
      { kind: 'pendingApproval', count: pendingApproval }
    ]
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period, asOfUtc: now.toISOString(), nextRefreshAtUtc: stock.nextRefreshAtUtc, configuration: mayConfigure ? configuration : null, canConfigure: mayConfigure && configuration !== null, alerts }
  })
  requireUnchangedOperationsAccess(access, await resolveDashboardOperationsAccess(context, input))
  await requireDashboardCurrentSession(context, access.actor)
  if (mayConfigure && !await canConfigureDashboardAlerts(context, access.actor)) throw new RpcFault('ACCESS_DENIED')
  return result
}
