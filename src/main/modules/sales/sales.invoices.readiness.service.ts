// src\main\modules\sales\sales.invoices.readiness.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { canSeeSensitiveSalesCustomers } from './sales.deliveries.draft.service'
import { verifySalesCustomer, verifySalesScope } from './sales.orders.eligibility'
import { isSalesInvoiceReadinessRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesInvoiceReadinessRequest, SalesInvoiceReadinessReport,
  SalesInvoiceReadinessIssue } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { verifySalesInvoiceDraftTax } from './sales.invoices.readiness.tax'
import { inspectSalesInvoiceApprovalEvidence } from './sales.invoices.readiness.approval'
import { inspectSalesReceivables } from './sales.invoices.readiness.accounts'
import { inspectSalesInvoiceSource } from './sales.invoices.readiness.integrity'

export const salesInvoiceReadinessService = {
  async inspect(context: RpcContext, input: SalesInvoiceReadinessRequest):
    Promise<SalesInvoiceReadinessReport> {
    if (!isSalesInvoiceReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const invoice = await tx.salesInvoice.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.invoiceId
      }, include: { lines: true, currencyTotals: true } })
      if (!invoice || !invoice.customerPartyId) throw new RpcFault('INVALID_REQUEST')
      await verifySalesCustomer(tx, actor, invoice.customerPartyId, sensitive)
      const issues: SalesInvoiceReadinessIssue[] = []
      if (invoice.status !== 'DRAFT') issues.push('INVOICE_NOT_DRAFT')
      const source = await inspectSalesInvoiceSource(tx, actor, invoice)
      if (!source.orderVerified) issues.push('SOURCE_ORDER_INVALID')
      if (!source.sourceVerified) issues.push('SOURCE_DELIVERY_INVALID')
      if (!source.stockVerified) issues.push('SOURCE_MOVEMENT_MISMATCH')
      if (!source.auditFound) issues.push('SOURCE_AUDIT_MISSING')
      const tax = verifySalesInvoiceDraftTax(invoice)
      issues.push(...tax.issues)
      const approvalFound = await inspectSalesInvoiceApprovalEvidence(tx, actor, invoice)
      if (!approvalFound) issues.push('INVOICE_APPROVAL_NOT_APPLIED')
      const currencies = await inspectSalesReceivables(tx, actor, invoice)
      if (currencies.length !== invoice.currencyTotals.length ||
        currencies.some((row) => !row.receivableAccountReady)) {
        issues.push('RECEIVABLE_ACCOUNT_MISSING')
      }
      issues.push('CUSTOMER_CREDIT_VERIFICATION_REQUIRED', 'ACCOUNTING_MODULE_PENDING')
      return { invoiceId: invoice.id, invoiceVersion: invoice.version,
        status: invoice.status, deliverySourceVerified: source.sourceVerified,
        sourceStockEvidenceVerified: source.stockVerified,
        sourceAuditEvidenceFound: source.auditFound,
        invoiceApprovalEvidenceFound: approvalFound,
        invoiceTaxFinalized: false, customerCreditVerified: false,
        accountingPostingEnabled: false, financialPostingPerformed: false,
        canPostNow: false, currencies, issues: [...new Set(issues)] }
    })
  }
}
