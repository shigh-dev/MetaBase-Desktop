// src/main/modules/sales/sales.invoices.readiness.integrity.ts
import { createHash } from 'node:crypto'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'
import { deriveSalesInvoiceLine } from './sales.invoices.tax'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export async function inspectSalesInvoiceSource(
  tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice
): Promise<{ sourceVerified: boolean; stockVerified: boolean;
  auditFound: boolean; orderVerified: boolean; costEvidencePresent: boolean }> {
  const audits = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, resourceType: 'SALES_INVOICE',
    resourceId: invoice.id, actionCode: 'SALES_INVOICE_CREATE_DRAFT',
    resourceVersionAfter: 1, outcome: 'SUCCESS'
  }, select: { afterSnapshot: true, afterStateHash: true }, take: 2 })
  const totalsDigest = createHash('sha256').update(JSON.stringify([...invoice.currencyTotals].sort((a,b) => a.currencyCode.localeCompare(b.currencyCode)).map(row => [row.currencyCode,row.lineCount,row.grossAmountMinor.toString(),row.taxAmountMinor.toString(),row.totalAmountMinor.toString(), ...(row.laborFeeMinor > 0n ? [row.laborFeeMinor.toString()] : [])]))).digest('hex')
  const snapshot = audits[0]?.afterSnapshot
  const auditFound = audits.length === 1 && isInventoryRecord(snapshot) && snapshot.invoiceId === invoice.id &&
    snapshot.orderId === invoice.salesOrderId && snapshot.deliveryId === invoice.deliveryNoteId &&
    snapshot.expectedLineCount === invoice.lines.length && snapshot.totalsDigest === totalsDigest &&
    snapshot.status === 'DRAFT' && snapshot.version === 1 &&
    audits[0].afterStateHash === createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
  if (!invoice.salesOrderId || !invoice.deliveryNoteId ||
    !invoice.customerPartyId) return { sourceVerified: false,
    stockVerified: false, auditFound, orderVerified: false, costEvidencePresent: false }
  const noteIds=[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
  const [notes, order] = await Promise.all([
    tx.deliveryNote.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, id:{in:noteIds},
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
    (order.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined === true && ['APPLIED','LOCAL'].includes((await salesOrderApprovalEvidence(tx, actor, order)).kind)
  if (!noteIds.includes(invoice.deliveryNoteId)||notes.length!==noteIds.length||notes.some(note=>note.status!=='POSTED'||note.postedAt===null)||
    !order || !orderVerified || notes.reduce((sum,n)=>sum+n.lines.length,0) !== invoice.lines.length ||
    !invoice.lines.length) return { sourceVerified: false,
      stockVerified: false, auditFound, orderVerified, costEvidencePresent: false }
  const orders = new Map(order.lines.map((line) => [line.id, line]))
  const deliveries = new Map(notes.flatMap(note=>note.lines.map(line=>[line.id,line] as const)))
  const notesById=new Map(notes.map(note=>[note.id,note]))
  let sourceVerified = true
  let stockVerified = true
  let costEvidencePresent = true
  const used = new Set<string>()
  for (const line of invoice.lines) {
    const src = line.salesOrderLineId ? orders.get(line.salesOrderLineId) : null
    const delivered = line.deliveryNoteLineId ? deliveries.get(line.deliveryNoteLineId) : null
    const note=line.deliveryNoteId?notesById.get(line.deliveryNoteId):undefined
    if (!note||!src || !delivered || line.salesOrderId !== order.id ||
      line.deliveryNoteId !== note.id || delivered.deliveryNoteId!==note.id || (src.warehouseId??order.fulfillmentWarehouseId)!==note.warehouseId || delivered.salesOrderLineId !== src.id ||
      delivered.warehouseId !== note.warehouseId || used.has(delivered.id)) {
      sourceVerified = false
      stockVerified = false
      costEvidencePresent = false
      continue
    }
    used.add(delivered.id)
    try {
      const expected = deriveSalesInvoiceLine(src, delivered)
      if (line.invoicedQuantityScaled !== delivered.postedQuantityScaled ||
        line.invoicedBaseQuantityScaled !== delivered.postedBaseQuantityScaled ||
        line.productId !== src.productId ||
        line.productVariantId !== src.productVariantId || line.unitId !== src.unitId ||
        line.unitOwnerKey !== src.unitOwnerKey || line.currencyCode !== src.currencyCode ||
        line.quantityScale !== src.quantityScale || line.baseQuantityScale !== src.baseQuantityScale ||
        line.conversionNumerator !== src.conversionNumerator || line.conversionDenominator !== src.conversionDenominator ||
        line.unitPriceScaled !== src.unitPriceScaled || line.unitPriceScale !== src.unitPriceScale ||
        line.priceSelectionMode!==src.priceSelectionMode||line.priceListIdSnapshot!==src.priceListIdSnapshot||line.priceListItemIdSnapshot!==src.priceListItemIdSnapshot||
        line.warehouseId !== note.warehouseId || line.lineKey !== delivered.lineKey ||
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
      quantityDeltaScaled: true, baseQuantityDeltaScaled: true, totalCostMinor: true, costCurrencyCode: true, valuationMethodSnapshot: true, warehouseId: true, productId: true, productVariantId: true }, take: 2 })
    if (movements.length !== 1 || !delivered.sourceStockMovementId ||
      !delivered.sourceStockMovementEventId ||
      movements[0].id !== delivered.sourceStockMovementId ||
      movements[0].eventId !== delivered.sourceStockMovementEventId ||
      movements[0].warehouseId !== note.warehouseId || movements[0].productId !== line.productId ||
      movements[0].productVariantId !== line.productVariantId ||
      movements[0].quantityDeltaScaled !== 0n - delivered.postedQuantityScaled ||
      movements[0].baseQuantityDeltaScaled !== 0n - delivered.postedBaseQuantityScaled) {
      stockVerified = false
    }
    const movement = movements[0]
    if (movements.length !== 1 || !movement || movement.totalCostMinor === null || !movement.costCurrencyCode || !movement.valuationMethodSnapshot) costEvidencePresent = false
  }
  return { sourceVerified, stockVerified, auditFound, orderVerified, costEvidencePresent: costEvidencePresent && stockVerified }
}
