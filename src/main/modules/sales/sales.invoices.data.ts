import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales/sales.invoices.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesInvoiceSummary, SalesInvoiceRecord, SalesInvoiceCurrency } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'

export const salesInvoiceSummarySelect = {
  id: true, invoiceCode: true, legalEntityId: true, branchId: true,
  salesOrderId: true, deliveryNoteId: true, status: true, customerNameSnapshot: true,
  expectedLineCount: true, currencyTotalCount: true, version: true,
  createdAt: true, updatedAt: true
} as const satisfies Prisma.SalesInvoiceSelect

type Summary = Prisma.SalesInvoiceGetPayload<{ select: typeof salesInvoiceSummarySelect }>
type Full = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export function salesInvoiceSummary(row: Summary): SalesInvoiceSummary {
  return { id: row.id, invoiceCode: row.invoiceCode,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    salesOrderId: row.salesOrderId, deliveryNoteId: row.deliveryNoteId,
    status: row.status, customerNameSnapshot: row.customerNameSnapshot, expectedLineCount: row.expectedLineCount,
    currencyTotalCount: row.currencyTotalCount, version: row.version,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }
}

export function salesInvoiceRecord(row: Full): SalesInvoiceRecord {
  if (!['DRAFT', 'APPROVED', 'POSTED'].includes(row.status) || row.source !== 'DELIVERY_NOTE' ||
    row.lines.length !== row.expectedLineCount ||
    row.currencyTotals.length !== row.currencyTotalCount ||
    row.currencyTotals.some((entry) => !isCurrencyCode(entry.currencyCode)) ||
    row.lines.some((entry) => !isCurrencyCode(entry.currencyCode))) {
    throw new Error('UNSUPPORTED_SALES_INVOICE_RECORD')
  }
  return { ...salesInvoiceSummary(row), customerPartyId: row.customerPartyId,
    customerNameSnapshot: row.customerNameSnapshot,
    taxCalculationStatus: ['APPROVED','POSTED'].includes(row.status) && row.currencyTotals.every(entry => entry.isFinalized) ? 'FINAL' : 'SOURCE_VERIFIED_INVOICE_PENDING',
    financialPostingEnabled: row.status === 'POSTED',
    lines: [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber).map((line) => ({
      id: line.id, deliveryNoteLineId: line.deliveryNoteLineId,
      salesOrderLineId: line.salesOrderLineId, productId: line.productId,
      productVariantId: line.productVariantId, productName: line.productNameSnapshot, unitName: line.unitNameSnapshot ?? line.unitCodeSnapshot ?? '', warehouseId: line.warehouseId,
      lineKey: line.lineKey, lineNumber: line.lineNumber,
      currencyCode: line.currencyCode as SalesInvoiceCurrency,
      quantityScale: line.quantityScale,
      invoicedQuantityScaled: line.invoicedQuantityScaled.toString(),
      invoicedBaseQuantityScaled: line.invoicedBaseQuantityScaled.toString(),
      unitPriceScaled: line.unitPriceScaled.toString(),
      grossAmountMinor: line.grossAmountMinor.toString(),
      discountMinor: line.discountMinor.toString(),
      taxableAmountMinor: line.taxableAmountMinor.toString(),
      taxMinor: line.taxMinor.toString(),
      lineTotalMinor: line.lineTotalMinor.toString()
    })),
    currencyTotals: [...row.currencyTotals].sort((a, b) =>
      a.currencyCode.localeCompare(b.currencyCode)).map((entry) => ({
      currencyCode: entry.currencyCode as SalesInvoiceCurrency,
      lineCount: entry.lineCount, grossAmountMinor: entry.grossAmountMinor.toString(),
      discountMinor: entry.totalDiscountMinor.toString(),
      taxableAmountMinor: entry.taxableAmountMinor.toString(),
      taxAmountMinor: entry.taxAmountMinor.toString(),
      totalAmountMinor: entry.totalAmountMinor.toString(),
      ...(entry.laborFeeMinor > 0n ? { laborFeeMinor: entry.laborFeeMinor.toString() } : {}),
      isFinalized: entry.isFinalized
    })) }
}
