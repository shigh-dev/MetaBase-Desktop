// src/main/modules/dashboard/dashboard.service.ts
import { connectDatabase } from '../../database/client'
import { withFeatureReadChecks } from '../../platform/authorization/feature.authorization'
import type { FeatureScope } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardContextRequest, DashboardSnapshot, DashboardComparison } from '../../../shared/contracts/dashboard/dashboard'
import { authorizeDashboardBranch, requireDashboardActiveBranch, requireDashboardCurrentSession } from './dashboard.scope'
import { DashboardPeriodError, resolveDashboardPeriod, resolveDashboardComparisonWindow } from './dashboard-period'
import { readDashboardNetSales, readDashboardPurchases, readDashboardSalesCount } from './dashboard-commerce.service'
import { readDashboardCustomers, readDashboardNewCustomers } from './dashboard-customers.service'
import { readDashboardInvoiceBalances, readDashboardGrossProfit, readDashboardCashLedger } from './dashboard-finance.service'
import { readDashboardInventoryValue } from './dashboard-inventory.service'
import { SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { SALES_RPC_GATE_PERMISSION } from '../sales/sales.rpc-policy'
import { SALES_RETURNS_PERMISSIONS, SALES_RETURNS_RPC_GATE } from '../sales-returns/sales-returns.access'
import { PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { PURCHASING_RPC_GATE_PERMISSION } from '../purchasing/purchasing.rpc-policy'
import { PURCHASE_RETURN_PERMISSIONS } from '../purchase-returns/purchase-returns.permission-definitions'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from '../purchase-returns/purchase-returns.rpc-policy'
import { PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { ACCOUNTING_PERMISSIONS, ACCOUNTING_RPC_GATE_PERMISSION } from '../accounting/accounting.access'
import { INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { INVENTORY_RPC_GATE_PERMISSION } from '../inventory/inventory.rpc-policy'
import { PAYMENTS_PERMISSIONS, PAYMENTS_RPC_GATE_PERMISSION } from '../payments/payments.access'
import { PRODUCT_PERMISSIONS } from '../products/products.permissions'

export async function resolveDashboardReadAccess(context: RpcContext, input: DashboardContextRequest) {
  const initial = await authorizeDashboardBranch(context, input)
  return withFeatureReadChecks(context, async (actor, requirePermission) => {
    if (actor.sessionId !== initial.sessionId || actor.userId !== initial.userId || actor.tenantId !== initial.tenantId ||
        actor.deviceId !== initial.deviceId || actor.membershipId !== initial.membershipId) throw new RpcFault('ACCESS_DENIED')
    const tenant: FeatureScope = { scope: 'TENANT' }
    const entity: FeatureScope = { scope: 'LEGAL_ENTITY', legalEntityId: input.legalEntityId }
    const branch: FeatureScope = { scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId }
    const check = async (code: string, scope: FeatureScope): Promise<boolean> => {
      try { await requirePermission(code, scope); return true }
      catch (error) {
        if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
        throw error
      }
    }
    const customers = await check(PARTIES_PERMISSIONS.VIEW, tenant)
    const sensitive = customers && await check(PARTIES_PERMISSIONS.SENSITIVE_VIEW, tenant)
    const sales = sensitive && await check(SALES_RPC_GATE_PERMISSION, tenant) && await check(SALES_PERMISSIONS.INVOICES_VIEW, branch)
    const salesReturns = sales && await check(SALES_RETURNS_RPC_GATE, tenant) && await check(SALES_RETURNS_PERMISSIONS.VIEW, branch)
    const purchases = sensitive && await check(PURCHASING_RPC_GATE_PERMISSION, tenant) &&
      await check(PURCHASING_PERMISSIONS.INVOICES_VIEW, branch) && await check(PURCHASE_RETURNS_RPC_GATE_PERMISSION, tenant) &&
      await check(PURCHASE_RETURN_PERMISSIONS.VIEW, branch)
    const finance = sensitive && await check(ACCOUNTING_RPC_GATE_PERMISSION, tenant) &&
      await check(ACCOUNTING_PERMISSIONS.ACCOUNTS_VIEW, entity) && await check(ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, entity)
    const inventory = finance && salesReturns && purchases && await check(SALES_PERMISSIONS.DELIVERIES_VIEW, branch) &&
      await check(INVENTORY_RPC_GATE_PERMISSION, tenant) && await check(INVENTORY_PERMISSIONS.VIEW, branch) &&
      await check(INVENTORY_PERMISSIONS.BALANCES_VIEW, branch) && await check(INVENTORY_PERMISSIONS.MOVEMENTS_VIEW, branch)
    const payments = sensitive && await check(PAYMENTS_RPC_GATE_PERMISSION, tenant)
    const receipts = payments && await check(PAYMENTS_PERMISSIONS.RECEIPTS_VIEW, branch)
    const disbursements = payments && await check(PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW, branch)
    const paymentMethods = receipts && await check(PAYMENTS_PERMISSIONS.METHODS_VIEW, branch)
    const cash = payments && await check(PAYMENTS_PERMISSIONS.CASH_VIEW, branch)
    const products = salesReturns && await check(PRODUCT_PERMISSIONS.VIEW, tenant)
    return { actor, customers, sensitive, sales, salesReturns, purchases, finance, inventory, receipts, disbursements, paymentMethods, cash, products }
  })
}

export async function requireUnchangedDashboardReadAccess(
  context: RpcContext, input: DashboardContextRequest, before: Awaited<ReturnType<typeof resolveDashboardReadAccess>>
): Promise<void> {
  const after = await resolveDashboardReadAccess(context, input)
  const a = before.actor, b = after.actor
  if (a.sessionId !== b.sessionId || a.userId !== b.userId || a.tenantId !== b.tenantId ||
      a.deviceId !== b.deviceId || a.membershipId !== b.membershipId ||
      Object.keys(before).some(key => key !== 'actor' && before[key as keyof typeof before] !== after[key as keyof typeof after])) {
    throw new RpcFault('ACCESS_DENIED')
  }
  await requireDashboardCurrentSession(context, a)
}

export async function readDashboardSnapshot(context: RpcContext, input: DashboardContextRequest): Promise<DashboardSnapshot> {
  const access = await resolveDashboardReadAccess(context, input)
  const { actor, customers, sensitive, sales, salesReturns, purchases, finance, inventory } = access
  const db = await connectDatabase()
  const snapshot = await db.$transaction(async tx => {
    const activeBranch = await requireDashboardActiveBranch(tx, actor, input)
    const now = new Date()
    let resolved
    try { resolved = resolveDashboardPeriod(input.period, activeBranch.timeZone, now) }
    catch (error) {
      if (error instanceof DashboardPeriodError) throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE')
      throw error
    }
    const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
    const period = { gte: new Date(resolved.fromInclusive), lt: new Date(Math.min(Date.parse(resolved.toExclusive), now.getTime() + 1)) }
    const [netSales, grossProfit, purchaseValue, totalCustomers, inventoryValue, salesTransactions, cashBalance] = await Promise.all([
      salesReturns ? readDashboardNetSales(tx, scope, period) : dashboardDenied(),
      finance && salesReturns ? readDashboardGrossProfit(tx, scope, period) : dashboardDenied(),
      purchases ? readDashboardPurchases(tx, scope, period) : dashboardDenied(),
      customers ? readDashboardCustomers(tx, actor.tenantId, period, sensitive) : dashboardDenied(),
      inventory ? readDashboardInventoryValue(tx, actor, scope, now) : dashboardDenied(),
      sales ? readDashboardSalesCount(tx, scope, period) : dashboardDenied(),
      finance && access.cash ? readDashboardCashLedger(tx, scope, now) : dashboardDenied()
    ])
    const receivables = finance && salesReturns && purchases && access.receipts && access.disbursements
      ? await readDashboardInvoiceBalances(tx, actor, scope, 'receivables') : dashboardDenied()
    const payables = finance && salesReturns && purchases && access.receipts && access.disbursements
      ? await readDashboardInvoiceBalances(tx, actor, scope, 'payables') : dashboardDenied()
    const balances = { cashBalance, receivables, payables }
    const window = resolveDashboardComparisonWindow(resolved, now)
    let comparison: DashboardComparison | null = null
    if (window) {
      const previous = { gte: new Date(window.previousFromInclusive), lt: new Date(window.previousToExclusive) }
      const [previousSales, previousProfit, previousPurchases, previousCustomers, previousTransactions] = await Promise.all([
        netSales.status === 'READY' ? readDashboardNetSales(tx, scope, previous) : netSales,
        grossProfit.status === 'READY' ? readDashboardGrossProfit(tx, scope, previous) : grossProfit,
        purchaseValue.status === 'READY' ? readDashboardPurchases(tx, scope, previous) : purchaseValue,
        totalCustomers.status === 'READY'
          ? readDashboardNewCustomers(tx, actor.tenantId, previous, sensitive).then(dashboardReady)
          : totalCustomers,
        salesTransactions.status === 'READY' ? readDashboardSalesCount(tx, scope, previous) : salesTransactions
      ])
      comparison = { ...window, netSales: previousSales, grossProfit: previousProfit,
        purchases: previousPurchases, newCustomers: previousCustomers, salesTransactions: previousTransactions }
    }
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period: resolved, asOfUtc: now.toISOString(),
      kpis: { netSales, grossProfit, purchases: purchaseValue, totalCustomers, inventoryValue, salesTransactions, ...balances }, comparison }
  })
  await requireUnchangedDashboardReadAccess(context, input, access)
  return snapshot
}
