// src/main/modules/sales/sales.invoices.readiness.approval.ts
import { createHash, randomUUID } from 'node:crypto'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export async function inspectSalesInvoiceApprovalEvidence(
  tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice
): Promise<boolean> {
  if (invoice.status !== 'APPROVED' && invoice.status !== 'POSTED') return false
  const approvedVersion = invoice.status === 'POSTED' ? invoice.version - 1 : invoice.version
  if (invoice.approvalReference?.startsWith('LOCAL-SI:')) {
    const event = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, eventId: invoice.approvalReference.slice(9), resourceType: 'SALES_INVOICE',
      resourceId: invoice.id, actionCode: 'SALES_INVOICE_APPROVE_LOCAL', outcome: 'SUCCESS' },
      select: { afterSnapshot: true, afterStateHash: true, resourceVersionAfter: true, actorUserId: true } })
    return !!event && !!invoice.approvedAt && !!invoice.approvedById && invoice.creditCheckPassed === true &&
      invoice.creditApprovalReference === invoice.approvalReference && invoice.requestedById === invoice.approvedById &&
      event.actorUserId === invoice.approvedById && event.resourceVersionAfter === approvedVersion &&
      isInventoryRecord(event.afterSnapshot) && event.afterSnapshot.status === 'APPROVED' &&
      event.afterSnapshot.version === approvedVersion && event.afterSnapshot.taxFinalized === true && event.afterSnapshot.creditAccepted === true &&
      event.afterSnapshot.digest === salesInvoiceApprovalDigest(invoice) &&
      event.afterStateHash === hash(event.afterSnapshot)
  }
  if (!invoice.approvalReference || !invoice.approvedAt ||
    !invoice.approvedById || !invoice.createdById ||
    invoice.approvedById === invoice.createdById) return false
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, resourceType: 'SALES_INVOICE',
    resourceId: invoice.id, status: 'APPLIED', source: 'WORKFLOW',
    category: 'SALE', executionMode: 'ONLINE_REQUIRED',
    actionCode: 'sales.invoices.approve',
    requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    resultDocumentType: 'SALES_INVOICE', resultDocumentId: invoice.id
  }, take: 2 })
  if (requests.length !== 1) return false
  const request = requests[0]
  return !!request.appliedAt && !!request.approvedAt &&
    request.approvedAt <= request.appliedAt &&
    !!request.appliedByMembershipId && !!request.resourceFingerprint &&
    request.resourceVersion !== null &&
    request.resourceVersion <= invoice.version &&
    request.resultDocumentVersion === approvedVersion &&
    request.verifiedRejectionCount === 0 &&
    request.verifiedApprovalCount >= request.minimumApproverCount &&
    request.minimumApproverCount > 0 &&
    (request.finalApprovalReference ?? request.requestKey) ===
      invoice.approvalReference
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

export function salesInvoiceApprovalDigest(invoice: Invoice): string {
  return hash({ id: invoice.id, tenantId: invoice.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, customerPartyId: invoice.customerPartyId, invoiceCode: invoice.invoiceCode,
    salesOrderId: invoice.salesOrderId, deliveryNoteId: invoice.deliveryNoteId,
    invoiceDate: invoice.invoiceDate.toISOString(),
    lines: [...invoice.lines].sort((a,b) => a.id.localeCompare(b.id)).map(line => ({ id: line.id,
      order: line.salesOrderLineId, delivery: line.deliveryNoteLineId, product: line.productId, variant: line.productVariantId,
      warehouse: line.warehouseId, unit: line.unitId, unitOwner: line.unitOwnerKey, currency: line.currencyCode,
      quantity: line.invoicedQuantityScaled.toString(), base: line.invoicedBaseQuantityScaled.toString(),
      scale: line.quantityScale, baseScale: line.baseQuantityScale, conversionNumerator: line.conversionNumerator.toString(),
      conversionDenominator: line.conversionDenominator.toString(), lineKey: line.lineKey, price: line.unitPriceScaled.toString(), priceScale: line.unitPriceScale,
      gross: line.grossAmountMinor.toString(), discount: line.discountMinor.toString(), tax: line.taxMinor.toString(),
      net: line.taxableAmountMinor.toString(), total: line.lineTotalMinor.toString(),
      ...(line.priceSelectionMode?{sourceDelivery:line.deliveryNoteId,priceSelectionMode:line.priceSelectionMode,priceListIdSnapshot:line.priceListIdSnapshot,priceListItemIdSnapshot:line.priceListItemIdSnapshot}:{}) })),
    totals: [...invoice.currencyTotals].sort((a,b) => a.currencyCode.localeCompare(b.currencyCode)).map(row => ({
      currency: row.currencyCode, lineCount: row.lineCount, gross: row.grossAmountMinor.toString(),
      discount: row.totalDiscountMinor.toString(), tax: row.taxAmountMinor.toString(), total: row.totalAmountMinor.toString(), ...(row.laborFeeMinor > 0n ? { laborFeeMinor: row.laborFeeMinor.toString() } : {}) })) })
}

export async function appendLocalInvoiceApproval(tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice): Promise<string> {
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `sales.invoices.approval.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new Error('AUDIT_CHAIN_EXHAUSTED')
  const eventId = randomUUID(), occurredAt = new Date(), actionCode = 'SALES_INVOICE_APPROVE_LOCAL'
  const digest = salesInvoiceApprovalDigest(invoice)
  const beforeSnapshot = { status: 'DRAFT', version: invoice.version, digest }
  const afterSnapshot = { status: 'APPROVED', version: invoice.version + 1, digest, taxFinalized: true, creditAccepted: true }
  const changedFieldsSnapshot = { names: ['status','version','approvedAt','approvalReference','creditCheckPassed','taxSummarySnapshot','currencyTotals','lines'] }
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey, chainSequence: chainSequence.toString(),
    previousEventHash, actorUserId: actor.userId, actorMembershipId: actor.membershipId, actionCode, resourceId: invoice.id,
    occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: { eventId, tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, actorUserId: actor.userId, actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP', actionCode,
    resourceType: 'SALES_INVOICE', resourceId: invoice.id, resourceLegalEntityId: invoice.legalEntityId, resourceBranchId: invoice.branchId,
    resourceVersionBefore: invoice.version, resourceVersionAfter: invoice.version + 1, beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: hash(beforeSnapshot), afterStateHash: hash(afterSnapshot), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.invoices.approval.v1', payloadRedacted: true, payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash, eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { financialPosting: false, stockPosting: false }, occurredAt }, select: { id: true } })
  return `LOCAL-SI:${eventId}`
}
