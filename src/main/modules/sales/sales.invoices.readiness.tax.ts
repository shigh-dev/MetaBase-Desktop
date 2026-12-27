import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales/sales.invoices.readiness.tax.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesInvoiceReadinessIssue } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export function verifySalesInvoiceDraftTax(invoice: Invoice): {
  readonly totalsMatch: boolean
  readonly sourceTaxFinal: boolean
  readonly issues: readonly SalesInvoiceReadinessIssue[]
} {
  const issues: SalesInvoiceReadinessIssue[] = []
  const posted = invoice.status === 'POSTED'
  const approved = invoice.status === 'APPROVED' || posted
  const sourceTaxFinal = invoice.taxSummarySnapshot !== null &&
    typeof invoice.taxSummarySnapshot === 'object' &&
    !Array.isArray(invoice.taxSummarySnapshot) &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).calculationStatus ===
      (approved ? 'FINAL' : 'SOURCE_VERIFIED_INVOICE_PENDING') &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined === approved &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).sourceOrderTaxFinal === true &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).sourceOrderId === invoice.salesOrderId &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).sourceDeliveryId === invoice.deliveryNoteId &&
    (!approved || (invoice.taxSummarySnapshot as Record<string, unknown>).calculationMode === 'R08_NO_APPLICABLE_RULE')
  const noteIds=new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))
  const snapshotIds=invoice.taxSummarySnapshot&&typeof invoice.taxSummarySnapshot==='object'&&!Array.isArray(invoice.taxSummarySnapshot)?invoice.taxSummarySnapshot.sourceDeliveryIds:undefined
  const sourceSetMatches=noteIds.size<=1 ? snapshotIds===undefined : Array.isArray(snapshotIds)&&snapshotIds.length===noteIds.size&&new Set(snapshotIds).size===noteIds.size&&snapshotIds.every(id=>typeof id==='string'&&noteIds.has(id))
  if (!sourceTaxFinal||!sourceSetMatches) issues.push('SOURCE_TAX_NOT_FINAL')
  const totals = new Map<string, { count: number; gross: bigint;
    discount: bigint; taxable: bigint; tax: bigint; total: bigint }>()
  let linesMatch = invoice.lines.length === invoice.expectedLineCount &&
    invoice.expectedLineCount > 0 && invoice.expectedLineCount <= 100
  for (const line of invoice.lines) {
    if (!isCurrencyCode(line.currencyCode) ||
      line.status !== (posted ? 'POSTED' : approved ? 'APPROVED' : 'DRAFT') || line.invoicedQuantityScaled <= 0n ||
      line.grossAmountMinor <= 0n || line.discountMinor < 0n || line.taxMinor < 0n ||
      (approved && (line.discountMinor !== 0n || line.taxMinor !== 0n)) ||
      line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor ||
      line.lineTotalMinor !== line.taxableAmountMinor + line.taxMinor ||
      line.requiresStockMovement || (posted ? line.postedAt === null : line.postedAt !== null) || line.isTaxIncluded ||
      line.invoicedBaseQuantityScaled <= 0n || (approved ? !line.approvedAt : line.approvedAt !== null)) linesMatch = false
    const old = totals.get(line.currencyCode)
    totals.set(line.currencyCode, {
      count: (old?.count ?? 0) + 1,
      gross: (old?.gross ?? 0n) + line.grossAmountMinor,
      discount: (old?.discount ?? 0n) + line.discountMinor,
      taxable: (old?.taxable ?? 0n) + line.taxableAmountMinor,
      tax: (old?.tax ?? 0n) + line.taxMinor,
      total: (old?.total ?? 0n) + line.lineTotalMinor
    })
  }
  if (!linesMatch) issues.push('INVOICE_LINE_MISMATCH')
  const totalsMatch = invoice.currencyTotals.length === invoice.currencyTotalCount &&
    totals.size === invoice.currencyTotals.length &&
    invoice.currencyTotals.every((row) => {
      const sum = totals.get(row.currencyCode)
      return !!sum && sum.count === row.lineCount &&
        sum.gross === row.grossAmountMinor &&
        sum.discount === row.totalDiscountMinor &&
        row.lineDiscountMinor === row.totalDiscountMinor &&
        row.invoiceDiscountMinor === 0n &&
        sum.taxable === row.taxableAmountMinor &&
        sum.tax === row.taxAmountMinor &&
        row.laborFeeMinor >= 0n && sum.total + row.laborFeeMinor === row.totalAmountMinor && row.totalAmountMinor <= 9223372036854775807n && row.isFinalized === approved &&
        row.shippingAmountMinor === 0n && row.additionalChargesMinor === 0n &&
        row.roundingAdjustmentMinor === 0n && !row.taxIncluded &&
        (approved ? !!row.finalizedAt : row.finalizedAt === null)
    })
  if (!totalsMatch) issues.push('CURRENCY_TOTAL_MISMATCH')
  if (!approved) issues.push('INVOICE_TAX_RECALCULATION_REQUIRED')
  return { totalsMatch, sourceTaxFinal, issues }
}
