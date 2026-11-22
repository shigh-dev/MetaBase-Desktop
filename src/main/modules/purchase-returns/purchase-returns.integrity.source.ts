// src\main\modules\purchase-returns\purchase-returns.integrity.source.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'

export type PurchaseReturnIntegrityDocument = Prisma.PurchaseReturnGetPayload<{
  include: { lines: true }
}>

export interface PurchaseReturnSourceEvidence {
  readonly sourceInvoiceValid: boolean
  readonly sourceLinesValid: boolean
  readonly withinOriginalQuantities: boolean
  readonly currencyTotalsValid: boolean
}

export async function inspectPurchaseReturnSourceEvidence(
  tx: Prisma.TransactionClient, document: PurchaseReturnIntegrityDocument
): Promise<PurchaseReturnSourceEvidence> {
  const invoice = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, id: document.originalPurchaseInvoiceId,
    supplierPartyId: document.supplierPartyId
  }, include: { lines: true } })
  const sourceInvoiceValid = invoice !== null && invoice.status === 'POSTED' &&
    invoice.postedAt !== null && invoice.postedById !== null &&
    invoice.expectedLineCount > 0 && invoice.expectedLineCount === invoice.lines.length &&
    invoice.postedLineCount === invoice.expectedLineCount &&
    invoice.lines.every((line) => line.status === 'POSTED' && line.postedAt !== null)
  if (!invoice) return { sourceInvoiceValid: false, sourceLinesValid: false,
    withinOriginalQuantities: false, currencyTotalsValid: false }
  const sourceLines = new Map(invoice.lines.map((line) => [line.id, line]))
  const sourceLinesValid = document.lines.length > 0 && document.lines.length <= 100 &&
    document.expectedLineCount === document.lines.length &&
    new Set(document.lines.map((line) => line.originalPurchaseInvoiceLineId)).size ===
      document.lines.length && document.lines.every((line) => {
      const source = sourceLines.get(line.originalPurchaseInvoiceLineId)
      return source !== undefined && line.originalPurchaseInvoiceId === invoice.id &&
        line.purchaseReturnId === document.id && line.tenantId === document.tenantId &&
        line.legalEntityId === document.legalEntityId && line.branchId === document.branchId &&
        line.productId === source.productId && line.productVariantId === source.productVariantId &&
        line.unitId === source.unitId && line.unitOwnerKey === source.unitOwnerKey &&
        line.warehouseId === source.warehouseId &&
        line.currencyCode === source.currencyCode &&
        line.originalInvoiceCurrencyCode === source.currencyCode &&
        line.originalUnitPriceScaled === source.unitPriceScaled &&
        line.returnUnitPriceScaled === source.unitPriceScaled &&
        line.unitPriceScale === source.unitPriceScale &&
        line.quantityScale === source.quantityScale &&
        line.baseQuantityScale === source.baseQuantityScale &&
        line.conversionNumerator === source.conversionNumerator &&
        line.conversionDenominator === source.conversionDenominator &&
        line.returnedQuantityScaled > 0n && line.returnedBaseQuantityScaled > 0n &&
        line.returnedQuantityScaled <= source.invoicedQuantityScaled &&
        line.returnedBaseQuantityScaled <= source.invoicedBaseQuantityScaled &&
        line.disposition === 'RETURN_TO_SUPPLIER' && line.requiresStockMovement &&
        line.isStockItem && line.discountMinor === 0n && line.taxMinor === 0n
    })
  let withinOriginalQuantities = sourceLinesValid
  if (sourceLinesValid) {
    for (const line of document.lines) {
      const source = sourceLines.get(line.originalPurchaseInvoiceLineId)
      if (!source) { withinOriginalQuantities = false; break }
      const all = await tx.purchaseReturnLine.findMany({ where: {
        tenantId: document.tenantId, legalEntityId: document.legalEntityId,
        branchId: document.branchId, originalPurchaseInvoiceId: invoice.id,
        originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId,
        purchaseReturn: { is: { status: { notIn: ['CANCELLED'] } } }
      }, select: { returnedQuantityScaled: true, returnedBaseQuantityScaled: true }, take: 10001 })
      if (all.length >= 10001 || all.some((row) => row.returnedQuantityScaled <= 0n ||
        row.returnedBaseQuantityScaled <= 0n) ||
        all.reduce((sum, row) => sum + row.returnedQuantityScaled, 0n) >
          source.invoicedQuantityScaled ||
        all.reduce((sum, row) => sum + row.returnedBaseQuantityScaled, 0n) >
          source.invoicedBaseQuantityScaled) {
        withinOriginalQuantities = false
        break
      }
    }
  }
  let currencyTotalsValid = false
  try {
    const totals = purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
    const sums = new Map<string, bigint>()
    let valid = document.lines.length > 0
    for (const line of document.lines) {
      if (line.lineTotalMinor < 0n || line.grossAmountMinor !== line.lineTotalMinor ||
        line.discountMinor !== 0n || line.taxMinor !== 0n) valid = false
      sums.set(line.currencyCode, (sums.get(line.currencyCode) ?? 0n) + line.lineTotalMinor)
    }
    currencyTotalsValid = valid && sums.size === totals.length && totals.every((total) =>
      sums.get(total.currencyCode)?.toString() === total.totalMinor)
  } catch {
    currencyTotalsValid = false
  }
  return { sourceInvoiceValid, sourceLinesValid,
    withinOriginalQuantities, currencyTotalsValid }
}
