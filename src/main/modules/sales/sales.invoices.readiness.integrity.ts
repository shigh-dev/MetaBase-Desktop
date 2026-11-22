// src\main\modules\sales\sales.invoices.readiness.integrity.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'
import { deriveSalesInvoiceLine } from './sales.invoices.tax'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export async function inspectSalesInvoiceSource(
  tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice
): Promise<{ sourceVerified: boolean; stockVerified: boolean;
  auditFound: boolean; orderVerified: boolean }> {
  const auditCount = await tx.auditEvent.count({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, resourceType: 'SALES_INVOICE',
    resourceId: invoice.id, actionCode: 'SALES_INVOICE_CREATE_DRAFT',
    resourceVersionAfter: 1, outcome: 'SUCCESS'
  } })
  const auditFound = auditCount === 1
  if (!invoice.salesOrderId || !invoice.deliveryNoteId ||
    !invoice.customerPartyId) return { sourceVerified: false,
    stockVerified: false, auditFound, orderVerified: false }
  const [note, order] = await Promise.all([
    tx.deliveryNote.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, id: invoice.deliveryNoteId,
      salesOrderId: invoice.salesOrderId, customerPartyId: invoice.customerPartyId
    }, include: { lines: true } }),
    tx.salesOrder.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, id: invoice.salesOrderId,
      customerPartyId: invoice.customerPartyId
    }, include: { lines: true } })
  ])
  const orderVerified = !!order && !!order.confirmedAt && !!order.approvedAt &&
    !!order.approvalReference && order.creditCheckPassed === true &&
    !!order.taxSummarySnapshot &&
    typeof order.taxSummarySnapshot === 'object' &&
    !Array.isArray(order.taxSummarySnapshot) &&
    (order.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined === true
  if (!note || note.status !== 'POSTED' || note.postedAt === null ||
    !order || !orderVerified || note.lines.length !== invoice.lines.length ||
    !invoice.lines.length) return { sourceVerified: false,
      stockVerified: false, auditFound, orderVerified }
  const orders = new Map(order.lines.map((line) => [line.id, line]))
  const deliveries = new Map(note.lines.map((line) => [line.id, line]))
  let sourceVerified = true
  let stockVerified = true
  for (const line of invoice.lines) {
    const src = line.salesOrderLineId ? orders.get(line.salesOrderLineId) : null
    const delivered = line.deliveryNoteLineId ? deliveries.get(line.deliveryNoteLineId) : null
    if (!src || !delivered || line.salesOrderId !== order.id ||
      line.deliveryNoteId !== note.id || delivered.salesOrderLineId !== src.id ||
      delivered.warehouseId !== note.warehouseId) {
      sourceVerified = false
      stockVerified = false
      continue
    }
    try {
      const expected = deriveSalesInvoiceLine(src, delivered)
      if (line.invoicedQuantityScaled !== delivered.postedQuantityScaled ||
        line.invoicedBaseQuantityScaled !== delivered.postedBaseQuantityScaled ||
        line.productId !== src.productId ||
        line.productVariantId !== src.productVariantId ||
        line.grossAmountMinor !== expected.gross ||
        line.discountMinor !== expected.discount ||
        line.taxableAmountMinor !== expected.taxable ||
        line.taxMinor !== expected.tax || line.lineTotalMinor !== expected.total) {
        sourceVerified = false
      }
    } catch { sourceVerified = false }
    const movements = await tx.stockMovement.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, sourceType: 'DELIVERY_NOTE',
      sourceDocumentId: note.id, sourceLineKey: delivered.lineKey,
      movementType: 'SALES_ISSUE'
    }, select: { id: true, eventId: true,
      quantityDeltaScaled: true, baseQuantityDeltaScaled: true }, take: 2 })
    if (movements.length !== 1 || !delivered.sourceStockMovementId ||
      !delivered.sourceStockMovementEventId ||
      movements[0].id !== delivered.sourceStockMovementId ||
      movements[0].eventId !== delivered.sourceStockMovementEventId ||
      movements[0].quantityDeltaScaled !== 0n - delivered.postedQuantityScaled ||
      movements[0].baseQuantityDeltaScaled !== 0n - delivered.postedBaseQuantityScaled) {
      stockVerified = false
    }
  }
  return { sourceVerified, stockVerified, auditFound, orderVerified }
}
