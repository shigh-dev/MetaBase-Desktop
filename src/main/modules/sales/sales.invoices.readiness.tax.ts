// src\main\modules\sales\sales.invoices.readiness.tax.ts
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
  const sourceTaxFinal = invoice.taxSummarySnapshot !== null &&
    typeof invoice.taxSummarySnapshot === 'object' &&
    !Array.isArray(invoice.taxSummarySnapshot) &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).calculationStatus ===
      'SOURCE_VERIFIED_INVOICE_PENDING' &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined === false &&
    (invoice.taxSummarySnapshot as Record<string, unknown>).sourceOrderTaxFinal === true
  if (!sourceTaxFinal) issues.push('SOURCE_TAX_NOT_FINAL')
  const totals = new Map<string, { count: number; gross: bigint;
    discount: bigint; taxable: bigint; tax: bigint; total: bigint }>()
  let linesMatch = invoice.lines.length === invoice.expectedLineCount &&
    invoice.expectedLineCount > 0 && invoice.expectedLineCount <= 100
  for (const line of invoice.lines) {
    if (!['AFN', 'USD'].includes(line.currencyCode) ||
      line.status !== 'DRAFT' || line.invoicedQuantityScaled <= 0n ||
      line.grossAmountMinor <= 0n || line.discountMinor < 0n || line.taxMinor < 0n ||
      line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor ||
      line.lineTotalMinor !== line.taxableAmountMinor + line.taxMinor ||
      line.requiresStockMovement || line.postedAt !== null) linesMatch = false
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
        sum.total === row.totalAmountMinor && !row.isFinalized
    })
  if (!totalsMatch) issues.push('CURRENCY_TOTAL_MISMATCH')
  issues.push('INVOICE_TAX_RECALCULATION_REQUIRED')
  return { totalsMatch, sourceTaxFinal, issues }
}
