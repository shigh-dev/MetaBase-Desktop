// src/main/modules/sales/sales.invoices.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesCustomer, verifySalesWarehouse } from
  './sales.orders.eligibility'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'
import { verifyAppliedSalesDeliveryApproval } from './sales.deliveries.posting.approval'
import { deriveSalesInvoiceLine, sumSalesInvoiceCurrencies } from
  './sales.invoices.tax'
import type { DerivedInvoiceLine, InvoiceCurrencyTotals } from './sales.invoices.tax'
import type { CreateSalesInvoiceDraftRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'

type Tx = Prisma.TransactionClient
export interface SalesInvoiceSource {
  readonly note: Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>
  readonly order: Prisma.SalesOrderGetPayload<{ include: { lines: true } }>
  readonly lines: readonly DerivedInvoiceLine[]
  readonly totals: readonly InvoiceCurrencyTotals[]
  readonly customer: { readonly code: string; readonly displayName: string }
}

export async function resolvePostedInvoiceSource(
  tx: Tx, actor: SalesActor, input: CreateSalesInvoiceDraftRequest,
  sensitiveRead: boolean
): Promise<SalesInvoiceSource> {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const note = await tx.deliveryNote.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.deliveryId
  }, include: { lines: true } })
  if (!note || note.source !== 'SALES_ORDER' || note.status !== 'POSTED' ||
    !note.salesOrderId || note.sourceDocumentType !== 'SALES_ORDER' ||
    note.sourceDocumentId !== note.salesOrderId || !note.postedAt ||
    !note.approvedAt || !note.approvedById || !note.approvalReference ||
    !note.postedById ||
    note.postedLineCount !== note.expectedLineCount ||
    note.lines.length !== note.expectedLineCount ||
    note.expectedLineCount < 1 || note.expectedLineCount > 100 || note.cancelledAt) {
    throw new RpcFault('CONFLICT')
  }
  const customer = await verifySalesCustomer(tx, actor, note.customerPartyId, sensitiveRead)
  await verifyAppliedSalesDeliveryApproval(tx, actor, note)
  await verifySalesWarehouse(tx, actor, note.legalEntityId, note.branchId, note.warehouseId)
  const order = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, id: note.salesOrderId,
    customerPartyId: note.customerPartyId
  }, include: { lines: true } })
  if (!order || !['DELIVERED', 'PARTIALLY_DELIVERED', 'PARTIALLY_INVOICED'].includes(order.status) ||
    order.fulfillmentPolicy !== 'CHECK_ON_DELIVERY' ||
    order.isTaxIncluded ||
    !order.confirmedAt || !order.approvedAt || !order.approvalReference ||
    order.creditCheckPassed !== true || !order.requiresCreditCheck ||
    !order.taxSummarySnapshot || Array.isArray(order.taxSummarySnapshot) ||
    typeof order.taxSummarySnapshot !== 'object' ||
    (order.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined !== true ||
    order.lines.length !== order.expectedLineCount ||
    order.expectedLineCount < 1 || order.expectedLineCount > 100) {
    throw new RpcFault('CONFLICT')
  }
  const evidence = await salesOrderApprovalEvidence(tx, actor, order)
  if (evidence.kind !== 'APPLIED' && evidence.kind !== 'LOCAL') throw new RpcFault('ACCESS_DENIED')
  const sourceLines = new Map(order.lines.map((line) => [line.id, line]))
  const seen = new Set<string>()
  const lines: DerivedInvoiceLine[] = []
  for (const line of [...note.lines].sort((a, b) => a.lineNumber - b.lineNumber)) {
    const source = line.salesOrderLineId ? sourceLines.get(line.salesOrderLineId) : null
    if (!source || (source.warehouseId??order.fulfillmentWarehouseId)!==note.warehouseId || line.salesOrderId !== order.id ||
      line.warehouseId !== note.warehouseId || seen.has(line.lineKey) ||
      line.sourceStockMovementId === null ||
      line.sourceStockMovementEventId === null || !line.postedAt ||
      line.postedById !== note.postedById) throw new RpcFault('CONFLICT')
    const movements = await tx.stockMovement.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
      branchId: note.branchId, sourceType: 'DELIVERY_NOTE',
      sourceDocumentId: note.id, sourceLineKey: line.lineKey,
      movementType: 'SALES_ISSUE'
    }, select: { id: true, eventId: true, quantityDeltaScaled: true,
      baseQuantityDeltaScaled: true }, take: 2 })
    if (movements.length !== 1 ||
      movements[0].id !== line.sourceStockMovementId ||
      movements[0].eventId !== line.sourceStockMovementEventId ||
      movements[0].quantityDeltaScaled !== 0n - line.postedQuantityScaled ||
      movements[0].baseQuantityDeltaScaled !== 0n - line.postedBaseQuantityScaled) {
      throw new RpcFault('CONFLICT')
    }
    seen.add(line.lineKey)
    lines.push(deriveSalesInvoiceLine(source, line))
  }
  const duplicate = await tx.salesInvoice.count({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, deliveryNoteId: note.id
  } })
  if (duplicate !== 0) throw new RpcFault('CONFLICT')
  const anyLineAlreadyInvoiced = await tx.salesInvoiceLine.count({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId,
    deliveryNoteLineId: { in: note.lines.map((line) => line.id) }
  } })
  if (anyLineAlreadyInvoiced !== 0) throw new RpcFault('CONFLICT')
  return { note, order, lines, totals: sumSalesInvoiceCurrencies(lines, input.labor), customer }
}
