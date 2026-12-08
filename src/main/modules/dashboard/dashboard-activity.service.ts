// src/main/modules/dashboard/dashboard-activity.service.ts

import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { DashboardActivityResult, DashboardActivityItem, DashboardActivityKind, DashboardDestination, DashboardContextRequest, DashboardAction } from '../../../shared/contracts/dashboard/dashboard'
import { requireDashboardActiveBranch, requireDashboardCurrentSession } from './dashboard.scope'
import { resolveDashboardPeriod, DashboardPeriodError } from './dashboard-period'
import { resolveDashboardOperationsAccess, requireUnchangedOperationsAccess } from './dashboard-operations.access'

const LIMIT = 10

type ActivityRow = { id: string; at: Date | null; reference: string | null }
function toItems(rows: readonly ActivityRow[], kind: DashboardActivityKind, destination: DashboardDestination): DashboardActivityItem[] {
  return rows.flatMap(row => row.at ? [{ id: row.id, kind, reference: row.reference, occurredAt: row.at.toISOString(), destination }] : [])
}

export async function readDashboardActivity(context: RpcContext, input: DashboardContextRequest): Promise<DashboardActivityResult> {
  const access = await resolveDashboardOperationsAccess(context, input)
  const db = await connectDatabase()
  const result = await db.$transaction(async tx => {
    const branch = await requireDashboardActiveBranch(tx, access.actor, input)
    const now = new Date()
    let period
    try { period = resolveDashboardPeriod(input.period, branch.timeZone, now) }
    catch (error) { if (error instanceof DashboardPeriodError) throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE'); throw error }
    const scope = { tenantId: access.actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
    const date = { gte: new Date(period.fromInclusive), lt: new Date(Math.min(Date.parse(period.toExclusive), now.getTime() + 1)) }
    const where = { ...scope, status: 'POSTED' as const, postedAt: date }
    const orderBy = [{ postedAt: 'desc' as const }, { id: 'asc' as const }]
    const query = { where, orderBy, take: LIMIT }
    const [sales, returns, purchases, purchaseReturns, receipts, payments, customers, movements, sessions] = await Promise.all([
      access.sales ? tx.salesInvoice.findMany({ ...query, select: { id: true, postedAt: true, invoiceCode: true } }) : [],
      access.salesReturns ? tx.salesReturn.findMany({ ...query, select: { id: true, postedAt: true, returnCode: true } }) : [],
      access.purchases ? tx.purchaseInvoice.findMany({ ...query, select: { id: true, postedAt: true, invoiceCode: true } }) : [],
      access.purchases ? tx.purchaseReturn.findMany({ ...query, select: { id: true, postedAt: true, returnCode: true } }) : [],
      access.receipts ? tx.payment.findMany({ ...query, where: { ...where, direction: 'RECEIPT', OR: [{source:'SALES_INVOICE',sourceDocumentType:'SALES_INVOICE'},{source:'SYSTEM',sourceDocumentType:'CUSTOMER_ACCOUNT'}] }, select: { id: true, postedAt: true, paymentCode: true } }) : [],
      access.disbursements && access.purchases && access.receipts ? tx.payment.findMany({ ...query, where: { ...where, direction: 'DISBURSEMENT', source: 'PURCHASE_INVOICE', sourceDocumentType: 'PURCHASE_INVOICE' }, select: { id: true, postedAt: true, paymentCode: true } }) : [],
      access.customers ? tx.partyRole.findMany({ where: { tenantId: scope.tenantId, roleType: 'CUSTOMER', status: { not: 'ARCHIVED' }, archivedAt: null, createdAt: date, party: { archivedAt: null, mergedIntoPartyId: null, status: { notIn: ['DRAFT', 'MERGED', 'ARCHIVED'] }, ...(access.sensitive ? {} : { privacyLevel: 'TENANT', isSensitive: false }) } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIMIT, select: { id: true, createdAt: true } }) : [],
      access.movements ? tx.stockMovement.findMany({ where: { ...scope, postedAt: date }, orderBy, take: LIMIT, select: { id: true, postedAt: true } }) : [],
      access.sessions ? tx.posSession.findMany({ where: { ...scope, cashierUserId: access.actor.userId, openedAt: date }, orderBy: [{ openedAt: 'desc' }, { id: 'asc' }], take: LIMIT, select: { id: true, openedAt: true, sessionNumber: true } }) : []
    ])
    const items = [
      ...toItems(sales.map(x => ({ id: x.id, at: x.postedAt, reference: x.invoiceCode })), 'sale', 'sales'),
      ...toItems(returns.map(x => ({ id: x.id, at: x.postedAt, reference: x.returnCode })), 'salesReturn', 'salesReturns'),
      ...toItems(purchases.map(x => ({ id: x.id, at: x.postedAt, reference: x.invoiceCode })), 'purchase', 'purchasing'),
      ...toItems(purchaseReturns.map(x => ({ id: x.id, at: x.postedAt, reference: x.returnCode })), 'purchaseReturn', 'purchaseReturns'),
      ...toItems(receipts.map(x => ({ id: x.id, at: x.postedAt, reference: x.paymentCode })), 'receipt', 'payments'),
      ...toItems(payments.map(x => ({ id: x.id, at: x.postedAt, reference: x.paymentCode })), 'payment', 'payments'),
      ...toItems(customers.map(x => ({ id: x.id, at: x.createdAt, reference: null })), 'customerCreated', 'parties'),
      ...toItems(movements.map(x => ({ id: x.id, at: x.postedAt, reference: null })), 'inventoryMovement', 'inventory'),
      ...toItems(sessions.map(x => ({ id: x.id, at: x.openedAt, reference: x.sessionNumber })), 'pos', 'pos')
    ].sort((a,b) => b.occurredAt.localeCompare(a.occurredAt) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id)).slice(0, LIMIT)
    const actions: DashboardAction[] = []
    if (access.newSale) actions.push({ kind: 'newSale', destination: 'sales' })
    if (access.newPurchase) actions.push({ kind: 'newPurchase', destination: 'purchasing' })
    if (access.newProduct) actions.push({ kind: 'newProduct', destination: 'newProduct' })
    if (access.newCustomer) actions.push({ kind: 'newCustomer', destination: 'parties' })
    if (access.receivePayment) actions.push({ kind: 'receivePayment', destination: 'payments' })
    if (access.makePayment) actions.push({ kind: 'makePayment', destination: 'payments' })
    if (access.terminals) actions.push({ kind: 'pos', destination: 'pos' })
    if (access.inventoryView) actions.push({ kind: 'inventory', destination: 'inventory' })
    if (access.reports) actions.push({ kind: 'reports', destination: 'reports' })
    return { legalEntityId: input.legalEntityId, branchId: input.branchId, period, asOfUtc: now.toISOString(), items, actions, restricted: ![access.sales, access.salesReturns, access.purchases, access.receipts, access.disbursements, access.customers, access.movements, access.sessions].every(Boolean) }
  })
  requireUnchangedOperationsAccess(access, await resolveDashboardOperationsAccess(context, input))
  await requireDashboardCurrentSession(context, access.actor)
  return result
}
