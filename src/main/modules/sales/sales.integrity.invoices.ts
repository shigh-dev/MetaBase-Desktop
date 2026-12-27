// src\main\modules\sales\sales.integrity.invoices.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesIntegrityIssue, SalesIntegritySegment } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'

type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>
type Note = Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>
type Invoice = Prisma.SalesInvoiceGetPayload<{ include: { lines: true; currencyTotals: true } }>

export function inspectSalesInvoices(
  order: Order, notes: readonly Note[], invoices: readonly Invoice[]
): SalesIntegritySegment {
  const issues: SalesIntegrityIssue[] = []
  if (order.invoiceCount !== invoices.length) issues.push('ORDER_INVOICE_COUNT_MISMATCH')
  const noteMap = new Map(notes.map((note) => [note.id, note]))
  const sourceMap = new Map(order.lines.map((line) => [line.id, line]))
  const usedDeliveryLines = new Set<string>()
  for (const invoice of invoices) {
    const note = invoice.deliveryNoteId ? noteMap.get(invoice.deliveryNoteId) : null
    if (!note || invoice.salesOrderId !== order.id ||
      invoice.customerPartyId !== order.customerPartyId ||
      invoice.tenantId !== order.tenantId || invoice.legalEntityId !== order.legalEntityId ||
      invoice.branchId !== order.branchId ||
      invoice.expectedLineCount !== invoice.lines.length || invoice.lines.length === 0 ||
      invoice.currencyTotalCount !== invoice.currencyTotals.length) {
      issues.push('INVOICE_SOURCE_MISMATCH')
    }
    const noteLines = new Map(notes.flatMap(n=>n.lines.map(line=>[line.id,line] as const)))
    const money = new Map<string, {gross: bigint;discount: bigint;taxable: bigint;tax: bigint;total: bigint;count: number}>()
    for (const line of invoice.lines) {
      const deliveryLine = line.deliveryNoteLineId ? noteLines.get(line.deliveryNoteLineId) : null
      const orderLine = line.salesOrderLineId ? sourceMap.get(line.salesOrderLineId) : null
      if (!deliveryLine || !orderLine || line.salesOrderId !== order.id ||
        line.deliveryNoteId !== deliveryLine.deliveryNoteId || !noteMap.has(line.deliveryNoteId??'') ||
        line.warehouseId!==deliveryLine.warehouseId || (orderLine.warehouseId??order.fulfillmentWarehouseId)!==deliveryLine.warehouseId ||
        deliveryLine.salesOrderLineId !== orderLine.id ||
        line.productId !== orderLine.productId || line.productVariantId !== orderLine.productVariantId ||
        line.unitId !== orderLine.unitId || line.currencyCode !== orderLine.currencyCode ||
        line.invoicedQuantityScaled !== deliveryLine.postedQuantityScaled ||
        line.invoicedBaseQuantityScaled !== deliveryLine.postedBaseQuantityScaled ||
        line.grossAmountMinor - line.discountMinor + line.taxMinor !== line.lineTotalMinor ||
        line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor) {
        issues.push('INVOICE_LINE_MISMATCH')
      }
      if (line.deliveryNoteLineId) {
        if (usedDeliveryLines.has(line.deliveryNoteLineId)) {
          issues.push('DUPLICATE_DELIVERY_LINE_INVOICE')
        }
        usedDeliveryLines.add(line.deliveryNoteLineId)
      }
      const total = money.get(line.currencyCode) ??
        { gross: 0n, discount: 0n, taxable: 0n, tax: 0n, total: 0n, count: 0 }
      total.gross += line.grossAmountMinor
      total.discount += line.discountMinor
      total.taxable += line.taxableAmountMinor
      total.tax += line.taxMinor
      total.total += line.lineTotalMinor
      total.count += 1
      money.set(line.currencyCode, total)
    }
    if (money.size !== invoice.currencyTotals.length ||
      invoice.currencyTotals.some((currency) => {
        const row = money.get(currency.currencyCode)
        return !row || row.count !== currency.lineCount ||
          row.gross !== currency.grossAmountMinor ||
          row.discount !== currency.totalDiscountMinor ||
          row.discount !== currency.lineDiscountMinor + currency.invoiceDiscountMinor ||
          row.taxable !== currency.taxableAmountMinor ||
          row.tax !== currency.taxAmountMinor ||
          currency.laborFeeMinor < 0n || row.total + currency.laborFeeMinor !== currency.totalAmountMinor
      })) issues.push('INVOICE_CURRENCY_MISMATCH')
  }
  return { examined: invoices.length, valid: issues.length === 0,
    issues: [...new Set(issues)] }
}
