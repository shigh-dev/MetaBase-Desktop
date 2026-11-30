// src/main/modules/dashboard/dashboard-alerts.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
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
  let low: DashboardCount = config?.lowStockUnits == null ? dashboardUnavailable('CONFIGURATION_REQUIRED') : dashboardUnavailable('INCOMPLETE_SOURCE')
  const rows = await tx.stockBalance.findMany({ where, take: MAX_BALANCE_ROWS + 1, orderBy: { id: 'asc' }, select: {
    productVariantId: true, unitId: true, quantityScale: true, availableQuantityScaled: true, status: true,
    product: { select: { baseUnitId: true } }
  } })
  if (rows.length > MAX_BALANCE_ROWS) {
    out = dashboardUnavailable('UNSUPPORTED_SCOPE')
    if (config?.lowStockUnits != null) low = dashboardUnavailable('UNSUPPORTED_SCOPE')
  } else if (rows.every(row => row.status === 'CURRENT' && row.product.baseUnitId !== null && row.product.baseUnitId === row.unitId && Number.isInteger(row.quantityScale) && row.quantityScale >= 0 && row.quantityScale <= 18)) {
    const totals = new Map<string, bigint>()
    for (const row of rows) {
      const amount = row.availableQuantityScaled * 10n ** BigInt(18 - row.quantityScale)
      totals.set(row.productVariantId, (totals.get(row.productVariantId) ?? 0n) + amount)
    }
    const values = [...totals.values()]
    out = dashboardReady(values.filter(value => value <= 0n).length)
    if (config?.lowStockUnits != null) {
      const threshold = BigInt(config.lowStockUnits) * 10n ** 18n
      low = dashboardReady(values.filter(value => value > 0n && value <= threshold).length)
    }
  }
  let expired: DashboardCount = dashboardDenied()
  let expiring: DashboardCount = dashboardDenied()
  let nextRefreshAtUtc: string | null = null
  if (tracking) {
    const days = config?.expiryWarningDays ?? null
    expiring = days === null ? dashboardUnavailable('CONFIGURATION_REQUIRED') : dashboardUnavailable('INCOMPLETE_SOURCE')
    const incomplete = await tx.stockBalance.count({ where: { ...scope, lotId: { not: null }, status: { not: 'CURRENT' } } })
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
    const openTills = access.sessions ? dashboardReady(await tx.posSession.count({ where: { ...scope, cashierUserId: access.actor.userId, status: { in: ['OPENING', 'OPEN', 'SUSPENDED', 'CLOSING', 'PENDING_APPROVAL'] } } })) : dashboardDenied()
    const canReadInvoices = access.sales && access.purchases
    const countInvoices = async (pending: boolean): Promise<DashboardCount> => {
      if (!canReadInvoices) return dashboardDenied()
      const status = pending ? 'PENDING_APPROVAL' as const : 'DRAFT' as const
      const [sales, purchases] = await Promise.all([tx.salesInvoice.count({ where: { ...scope, status } }), tx.purchaseInvoice.count({ where: { ...scope, status } })])
      return dashboardReady(sales + purchases)
    }
    const alerts: DashboardAlert[] = [
      { kind: 'outOfStock', count: stock.out, destination: 'inventory' },
      { kind: 'lowStock', count: stock.low, destination: 'inventory' },
      { kind: 'expired', count: stock.expired, destination: 'inventory' },
      { kind: 'expiringSoon', count: stock.expiring, destination: 'inventory' },
      { kind: 'overdueReceivables', count: receivables, destination: 'sales' },
      { kind: 'overduePayables', count: payables, destination: 'purchasing' },
      { kind: 'openTills', count: openTills, destination: 'pos' },
      { kind: 'incompleteDocuments', count: await countInvoices(false) },
      { kind: 'pendingApproval', count: await countInvoices(true) }
    ]
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period, asOfUtc: now.toISOString(), nextRefreshAtUtc: stock.nextRefreshAtUtc, configuration: mayConfigure ? configuration : null, canConfigure: mayConfigure && configuration !== null, alerts }
  })
  requireUnchangedOperationsAccess(access, await resolveDashboardOperationsAccess(context, input))
  await requireDashboardCurrentSession(context, access.actor)
  if (mayConfigure && !await canConfigureDashboardAlerts(context, access.actor)) throw new RpcFault('ACCESS_DENIED')
  return result
}
