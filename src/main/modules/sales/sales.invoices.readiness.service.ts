// src/main/modules/sales/sales.invoices.readiness.service.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { OperationFault } from '../../platform/ipc/operation-fault'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import type { SalesActor } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeTaxOperation, TAX_PERMISSIONS } from '../tax/tax.permissions'
import { calculateTaxInTransaction } from '../tax/tax.calculator'
import { verifySalesCustomer, verifySalesScope } from './sales.orders.eligibility'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'
import { verifyAppliedSalesDeliveryApproval } from './sales.deliveries.posting.approval'
import { isSalesInvoiceReadinessRequest, isApproveLocalSalesInvoiceRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesInvoiceReadinessRequest, SalesInvoiceReadinessReport, SalesInvoiceReadinessIssue,
  ApproveLocalSalesInvoiceRequest } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesInvoiceSummary } from '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { verifySalesInvoiceDraftTax } from './sales.invoices.readiness.tax'
import { inspectSalesInvoiceApprovalEvidence, appendLocalInvoiceApproval } from './sales.invoices.readiness.approval'
import { inspectSalesReceivables } from './sales.invoices.readiness.accounts'
import { inspectSalesInvoiceSource } from './sales.invoices.readiness.integrity'
import { salesInvoiceSummary } from './sales.invoices.data'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { planSalesInvoicePosting, postSalesInvoice, verifyPostedSalesJournal } from './sales.invoices.posting'
import { isPostSalesInvoiceRequest } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { PostSalesInvoiceRequest } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'

type Tx = Prisma.TransactionClient
type Invoice = Prisma.SalesInvoiceGetPayload<{ include: { lines: true; currencyTotals: true } }>
type SourceEvidence = Awaited<ReturnType<typeof inspectSalesInvoiceSource>>
type TaxEvidence = ReturnType<typeof verifySalesInvoiceDraftTax>
async function getInvoice(tx: Tx, actor: SalesActor, input: SalesInvoiceReadinessRequest): Promise<Invoice> {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const invoice = await tx.salesInvoice.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.invoiceId }, include: { lines: true, currencyTotals: true } })
  if (!invoice || !invoice.customerPartyId) throw new RpcFault('INVALID_REQUEST')
  await verifySalesCustomer(tx, actor, invoice.customerPartyId, true)
  return invoice
}
async function approvalPermissions(context: RpcContext, input: SalesInvoiceReadinessRequest): Promise<SalesActor> {
  const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_POST, input.legalEntityId, input.branchId)
  await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW, input.legalEntityId, input.branchId)
  await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_MANAGE, input.legalEntityId, input.branchId)
  await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)
  return actor
}
async function postingPermissions(context: RpcContext, input: SalesInvoiceReadinessRequest): Promise<SalesActor> {
  const actor = await approvalPermissions(context, input)
  await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, input.legalEntityId)
  await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE, input.legalEntityId)
  return actor
}
export async function planLocalInvoiceApproval(
  tx: Tx, actor: SalesActor, invoice: Invoice,
  evidence?: { readonly source: SourceEvidence; readonly tax: TaxEvidence }
): Promise<SalesInvoiceReadinessIssue | null> {
  const ownerBlocker = await localSalesOwnerBlocker(tx, actor, invoice.legalEntityId, invoice.branchId)
  if (ownerBlocker) return ownerBlocker
  if (invoice.status !== 'DRAFT' || invoice.version >= 2147483647 || !invoice.customerPartyId || !invoice.salesOrderId || !invoice.deliveryNoteId ||
    invoice.source !== 'DELIVERY_NOTE' || !invoice.requiresApproval || !invoice.requiresCreditCheck || invoice.creditCheckPassed !== null ||
    invoice.creditApprovalReference || invoice.approvalReference || invoice.approvedAt || invoice.submittedAt || invoice.postedAt || invoice.cancelledAt || invoice.voidedAt ||
    invoice.postedLineCount !== 0 || invoice.isTaxIncluded || invoice.currencyTotals.length !== 1 ||
    invoice.lines.some(line => line.version >= 2147483647 || line.discountMinor !== 0n || line.taxMinor !== 0n || !line.isStockItem || line.requiresLotTracking || line.requiresSerialTracking || line.requiresExpiryCheck) ||
    invoice.currencyTotals[0].totalAmountMinor <= 0n || invoice.currencyTotals[0].totalAmountMinor > 9223372036854775807n)
    return 'LOCAL_INVOICE_UNSUPPORTED'
  const source = evidence?.source ?? await inspectSalesInvoiceSource(tx, actor, invoice)
  if (!source.orderVerified) return 'SOURCE_ORDER_INVALID'
  if (!source.sourceVerified) return 'SOURCE_DELIVERY_INVALID'
  if (!source.stockVerified) return 'SOURCE_MOVEMENT_MISMATCH'
  if (!source.auditFound) return 'SOURCE_AUDIT_MISSING'
  const tax = evidence?.tax ?? verifySalesInvoiceDraftTax(invoice)
  if (!tax.totalsMatch || !tax.sourceTaxFinal || tax.issues.some(issue => issue !== 'INVOICE_TAX_RECALCULATION_REQUIRED')) return 'INVOICE_LINE_MISMATCH'
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId }
  const accountScope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, partyId: invoice.customerPartyId, accountType: 'RECEIVABLE' as const }
  const [note, entity, approvalRequests, terms, holds, journals, duplicates] = await Promise.all([
    tx.deliveryNote.findFirst({ where: { ...scope, id: invoice.deliveryNoteId }, include: { lines: true } }),
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId, id: invoice.legalEntityId }, select: { countryCode: true } }),
    tx.approvalRequest.count({ where: { ...scope, resourceType: 'SALES_INVOICE', resourceId: invoice.id } }),
    tx.partyCreditTerm.count({ where: { ...accountScope, status: { in: ['DRAFT','ACTIVE','SUSPENDED'] } } }),
    tx.partyAccount.count({ where: { ...accountScope, OR: [{ status: { not: 'ACTIVE' } }, { requireCreditApproval: true }, { holdReasonCode: { not: null } }] } }),
    tx.journalEntry.count({ where: { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, OR: [{ salesInvoiceId: invoice.id }, { sourceType: 'SALES_INVOICE', sourceDocumentId: invoice.id }] } }),
    tx.salesInvoice.count({ where: { ...scope, deliveryNoteId: invoice.deliveryNoteId, id: { not: invoice.id } } })
  ])
  if (!note || !entity || duplicates || journals || approvalRequests) return 'LOCAL_APPROVAL_CONFLICT'
  if (terms || holds) return 'LOCAL_CREDIT_POLICY_EXISTS'
  try { await verifyAppliedSalesDeliveryApproval(tx, actor, note) }
  catch (error: unknown) { if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return 'SOURCE_DELIVERY_INVALID'; throw error }
  const at = new Date()
  const regionalRules = await tx.taxRule.count({ where: { tenantId: actor.tenantId, status: 'ACTIVE', countryCode: entity.countryCode,
    transactionType: { in: ['SALE','BOTH'] }, appliesToDomestic: true, effectiveFrom: { lte: at }, AND: [
      { OR: [{ legalEntityId: null }, { legalEntityId: invoice.legalEntityId }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] },
      { OR: [{ regionCode: { not: null } }, { cityCode: { not: null } }, { jurisdictionCode: { not: null } }] }
    ] } })
  if (regionalRules) return 'LOCAL_TAX_UNSUPPORTED'
  for (const line of invoice.lines) {
    const result = await calculateTaxInTransaction(tx, actor.tenantId, { productId: line.productId, partyId: invoice.customerPartyId,
      legalEntityId: invoice.legalEntityId, currencyCode: line.currencyCode, amountMinor: line.grossAmountMinor.toString(),
      quantityScaled: line.invoicedQuantityScaled.toString(), quantityScale: line.quantityScale, at: at.toISOString(),
      transactionType: 'SALE', movement: 'DOMESTIC', countryCode: entity.countryCode, regionCode: null, cityCode: null,
      jurisdictionCode: null, priceTaxIncluded: false }, line.unitId)
    if (result.status !== 'NO_APPLICABLE_RULE' || result.currencyCode !== line.currencyCode || result.inputAmountMinor !== line.grossAmountMinor.toString() ||
      result.totalTaxMinor !== '0' || result.totalWithholdingMinor !== '0' || result.netAmountMinor !== line.grossAmountMinor.toString() ||
      result.payableAmountMinor !== result.netAmountMinor || result.lines.length !== 0) return 'LOCAL_TAX_UNSUPPORTED'
  }
  return null
}
export async function approveLocalSalesInvoice(tx: Tx, actor: SalesActor, input: ApproveLocalSalesInvoiceRequest): Promise<SalesInvoiceSummary> {
  if (!isApproveLocalSalesInvoiceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const invoice = await getInvoice(tx, actor, input)
  if (invoice.status === 'APPROVED' && invoice.version === input.version + 1 && invoice.approvedById === actor.userId) {
    if (await localSalesOwnerBlocker(tx, actor, invoice.legalEntityId, invoice.branchId) || !await inspectSalesInvoiceApprovalEvidence(tx, actor, invoice) || verifySalesInvoiceDraftTax(invoice).issues.length !== 0) throw new RpcFault('CONFLICT')
    return salesInvoiceSummary(invoice)
  }
  if (invoice.version !== input.version) throw new RpcFault('CONFLICT')
  const blocker = await planLocalInvoiceApproval(tx, actor, invoice)
  if (blocker) throw new OperationFault(
    blocker === 'LOCAL_OWNER_REQUIRED' || blocker === 'LOCAL_SETTINGS_DISABLED' ? 'ACCESS_DENIED' :
    blocker === 'LOCAL_TAX_UNSUPPORTED' ? 'SALES_TAX_UNSUPPORTED' : 'SALES_ACCOUNTING_BLOCKED', blocker)
  const now = new Date(), reference = await appendLocalInvoiceApproval(tx, actor, invoice)
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId }
  const changed = await tx.salesInvoice.updateMany({ where: { ...scope, id: invoice.id, status: 'DRAFT', version: input.version }, data: {
    status: 'APPROVED', requestedById: actor.userId, approvedById: actor.userId, approvedAt: now,
    approvalReference: reference, creditApprovalReference: reference, creditCheckPassed: true,
    taxSummarySnapshot: { calculationStatus: 'FINAL', finalTaxDetermined: true, sourceOrderTaxFinal: true,
      sourceOrderId: invoice.salesOrderId, sourceDeliveryId: invoice.deliveryNoteId,
      ...((new Set(invoice.lines.map(line=>line.deliveryNoteId))).size>1?{sourceDeliveryIds:[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]}:{}), calculationMode: 'R08_NO_APPLICABLE_RULE', calculatedAt: now.toISOString() },
    currencyTotalsSnapshot: invoice.currencyTotals.map(row => ({ currencyCode: row.currencyCode, grossAmountMinor: row.grossAmountMinor.toString(),
      discountMinor: row.totalDiscountMinor.toString(), taxableAmountMinor: row.taxableAmountMinor.toString(), taxAmountMinor: row.taxAmountMinor.toString(),
      totalAmountMinor: row.totalAmountMinor.toString(), ...(row.laborFeeMinor > 0n ? { laborFeeMinor: row.laborFeeMinor.toString() } : {}), lineCount: row.lineCount, isFinalized: true })),
    updatedById: actor.userId, version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  for (const line of invoice.lines) {
    const result = await tx.salesInvoiceLine.updateMany({ where: { ...scope, salesInvoiceId: invoice.id, id: line.id, version: line.version, status: 'DRAFT' },
      data: { status: 'APPROVED', approvedAt: now, taxCalculationSnapshot: { calculationStatus: 'FINAL', calculationMode: 'R08_NO_APPLICABLE_RULE', taxMinor: '0', calculatedAt: now.toISOString() }, updatedById: actor.userId, version: { increment: 1 } } })
    if (result.count !== 1) throw new RpcFault('CONFLICT')
  }
  const totals = await tx.salesInvoiceCurrencyTotal.updateMany({ where: { ...scope, salesInvoiceId: invoice.id, isFinalized: false }, data: { isFinalized: true, calculatedAt: now, finalizedAt: now } })
  if (totals.count !== invoice.currencyTotals.length) throw new RpcFault('CONFLICT')
  const saved = await getInvoice(tx, actor, input)
  if (!await inspectSalesInvoiceApprovalEvidence(tx, actor, saved) || verifySalesInvoiceDraftTax(saved).issues.length !== 0) throw new RpcFault('CONFLICT')
  return salesInvoiceSummary(saved)
}
export const salesInvoiceReadinessService = {
  async inspect(context: RpcContext, input: SalesInvoiceReadinessRequest): Promise<SalesInvoiceReadinessReport> {
    if (!isSalesInvoiceReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW, input.legalEntityId, input.branchId)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    let localAllowed = true
    try { await approvalPermissions(context, input) }
    catch (error: unknown) { if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') localAllowed = false; else throw error }
    let postingAllowed = localAllowed
    if (postingAllowed) {
      try { await postingPermissions(context, input) }
      catch (error: unknown) { if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') postingAllowed = false; else throw error }
    }
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      const invoice = await getInvoice(tx, actor, input)
      if (!['DRAFT','APPROVED','POSTED'].includes(invoice.status)) throw new RpcFault('CONFLICT')
      const source = await inspectSalesInvoiceSource(tx, actor, invoice)
      const issues: SalesInvoiceReadinessIssue[] = []
      if (!['DRAFT','APPROVED','POSTED'].includes(invoice.status)) issues.push('INVOICE_NOT_DRAFT')
      if (!source.orderVerified) issues.push('SOURCE_ORDER_INVALID')
      if (!source.sourceVerified) issues.push('SOURCE_DELIVERY_INVALID')
      if (!source.stockVerified) issues.push('SOURCE_MOVEMENT_MISMATCH')
      if (!source.auditFound) issues.push('SOURCE_AUDIT_MISSING')
      if (!source.costEvidencePresent) issues.push('SOURCE_COST_EVIDENCE_MISSING')
      const tax = verifySalesInvoiceDraftTax(invoice)
      issues.push(...tax.issues)
      const approvalFound = await inspectSalesInvoiceApprovalEvidence(tx, actor, invoice)
      const finalized = ['APPROVED','POSTED'].includes(invoice.status) && approvalFound && tax.issues.length === 0 &&
        source.sourceVerified && source.stockVerified && source.auditFound && source.orderVerified
      if (!approvalFound) issues.push('INVOICE_APPROVAL_NOT_APPLIED')
      const currencies = (await inspectSalesReceivables(tx, actor, invoice)).map(row => ({ ...row, invoiceTaxFinalized: finalized }))
      if (currencies.length !== invoice.currencyTotals.length || currencies.some(row => !row.receivableAccountReady)) issues.push('RECEIVABLE_ACCOUNT_MISSING')
      if (!finalized) issues.push('CUSTOMER_CREDIT_VERIFICATION_REQUIRED')
      const blocker = invoice.status === 'DRAFT' ? (localAllowed ? await planLocalInvoiceApproval(tx, actor, invoice, { source, tax }) : 'LOCAL_PERMISSION_REQUIRED') : 'INVOICE_NOT_DRAFT'
      if (invoice.status === 'DRAFT' && blocker) issues.push(blocker)
      let canPostNow = false
      let journalCode: string | null = null
      if (invoice.status === 'APPROVED') {
        if (!postingAllowed) issues.push('POSTING_PERMISSION_REQUIRED')
        else {
          const plan = await planSalesInvoicePosting(tx, actor, invoice, new Date())
          if (plan.blocker !== null) issues.push(plan.blocker)
          else canPostNow = true
        }
      } else if (invoice.status === 'POSTED') {
        journalCode = await verifyPostedSalesJournal(tx, actor, invoice)
        if (!journalCode) issues.push('POSTING_JOURNAL_INVALID')
      }
      return { invoiceId: invoice.id, invoiceVersion: invoice.version, status: invoice.status, deliverySourceVerified: source.sourceVerified,
        sourceStockEvidenceVerified: source.stockVerified, sourceAuditEvidenceFound: source.auditFound, invoiceApprovalEvidenceFound: approvalFound,
        invoiceTaxFinalized: finalized, customerCreditVerified: finalized && invoice.creditCheckPassed === true,
        accountingPostingEnabled: postingAllowed, financialPostingPerformed: journalCode !== null, journalCode, canPostNow, canApproveLocal: blocker === null,
        currencies, issues: [...new Set(issues)] }
    }, { timeout: 30000 })
  },
  async post(context: RpcContext, input: PostSalesInvoiceRequest): Promise<SalesInvoiceSummary> {
    if (!isPostSalesInvoiceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await postingPermissions(context, input)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
      const invoice = await getInvoice(tx, actor, input)
      return postSalesInvoice(tx, actor, invoice, input)
    }, { isolationLevel: 'Serializable', timeout: 30000 })
  },
  async approveLocal(context: RpcContext, input: ApproveLocalSalesInvoiceRequest): Promise<SalesInvoiceSummary> {
    if (!isApproveLocalSalesInvoiceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await approvalPermissions(context, input)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    return db.$transaction(tx => approveLocalSalesInvoice(tx, actor, input), { isolationLevel: 'Serializable', timeout: 30000 })
  }
}
