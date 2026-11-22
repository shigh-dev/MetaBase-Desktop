// src\main\modules\sales\sales.integrity.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { verifySalesCustomer, verifySalesScope } from './sales.orders.eligibility'
import { isSalesIntegrityRequest } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import type { SalesIntegrityRequest, SalesIntegrityReport,
  SalesIntegrityIssue } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import { inspectSalesOrderIntegrity } from './sales.integrity.orders'
import { inspectSalesDeliveries } from './sales.integrity.deliveries'
import { inspectSalesInvoices } from './sales.integrity.invoices'
import { inspectSalesAuditEvidence } from './sales.integrity.audit'

export const salesIntegrityService = {
  async inspectOrder(context: RpcContext, input: SalesIntegrityRequest):
    Promise<SalesIntegrityReport> {
    if (!isSalesIntegrityRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeSalesOperation(context, SALES_PERMISSIONS.DELIVERIES_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId, input.branchId)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const order = await tx.salesOrder.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.orderId
      }, include: { lines: true } })
      if (!order) throw new RpcFault('INVALID_REQUEST')
      await verifySalesCustomer(tx, actor, order.customerPartyId, true)
      const [notes, invoices] = await Promise.all([
        tx.deliveryNote.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, salesOrderId: order.id
        }, include: { lines: true }, orderBy: [{createdAt: 'desc'}, {id: 'desc'}], take: 201 }),
        tx.salesInvoice.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, salesOrderId: order.id
        }, include: { lines: true, currencyTotals: true },
        orderBy: [{createdAt: 'desc'}, {id: 'desc'}], take: 201 })
      ])
      if (notes.length > 200 || invoices.length > 200) throw new RpcFault('BUSY')
      const [deliveries, audit] = await Promise.all([
        inspectSalesDeliveries(tx, actor, order, notes),
        inspectSalesAuditEvidence(tx, actor, input, {
          orderId: order.id, deliveryIds: notes.map((note) => note.id),
          invoiceIds: invoices.map((invoice) => invoice.id)
        })
      ])
      const invoiceReport = inspectSalesInvoices(order, notes, invoices)
      const orderReport = inspectSalesOrderIntegrity(order)
      const issues: SalesIntegrityIssue[] = [...new Set([
        ...orderReport.issues, ...deliveries.issues,
        ...invoiceReport.issues, ...audit.issues
      ])]
      return { orderId: order.id, orderVersion: order.version,
        orderStatus: order.status, checkedAt: new Date().toISOString(),
        readOnly: true, verifiesAuditCryptographicHashes: false,
        financialPostingEnabled: false, order: orderReport,
        deliveries, invoices: invoiceReport, audit, issues,
        consistentWithInspectedEvidence: issues.length === 0 }
    })
  }
}
