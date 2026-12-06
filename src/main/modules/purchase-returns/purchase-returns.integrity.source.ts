// src/main/modules/purchase-returns/purchase-returns.integrity.source.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'

import { allocatePurchaseReturnMoney, isValidReturnMoney } from '../../../shared/contracts/purchase-return-calculations'
import type { PurchaseReturnMoney } from '../../../shared/contracts/purchase-return-calculations'

export type PurchaseReturnIntegrityDocument = Prisma.PurchaseReturnGetPayload<{
  include: { lines: true }
}>

export interface PurchaseReturnSourceEvidence {
  readonly sourceInvoiceValid: boolean
  readonly sourceLinesValid: boolean
  readonly withinOriginalQuantities: boolean
  readonly currencyTotalsValid: boolean
}

export async function inspectPurchaseReturnSourceEvidenceWithInvoice(
  tx: Prisma.TransactionClient, document: PurchaseReturnIntegrityDocument
) {
  const invoice = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, id: document.originalPurchaseInvoiceId,
    supplierPartyId: document.supplierPartyId
  }, include: { lines: { take: 101 } } })
  const sourceInvoiceValid = invoice !== null && invoice.status === 'POSTED' &&
    invoice.postedAt !== null && invoice.postedById !== null &&
    invoice.expectedLineCount > 0 && invoice.expectedLineCount <= 100 && invoice.expectedLineCount === invoice.lines.length &&
    invoice.postedLineCount === invoice.expectedLineCount &&
    invoice.lines.every((line) => line.status === 'POSTED' && line.postedAt !== null &&
      line.tenantId === document.tenantId && line.legalEntityId === document.legalEntityId &&
      line.branchId === document.branchId && line.purchaseInvoiceId === invoice.id)
  if (!invoice) return { invoice: null, sourceInvoiceValid: false, sourceLinesValid: false,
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
        line.isStockItem && !source.isTaxIncluded && isValidReturnMoney(source) && isValidReturnMoney(line) &&
        line.taxableAmountMinor === line.grossAmountMinor - line.discountMinor &&
        line.grossAmountMinor * source.invoicedQuantityScaled === source.grossAmountMinor * line.returnedQuantityScaled &&
        line.discountMinor <= source.discountMinor && line.taxMinor <= source.taxMinor
    })
  let withinOriginalQuantities = sourceLinesValid
  if (sourceLinesValid) {
    const where = {
      tenantId: document.tenantId, legalEntityId: document.legalEntityId,
      branchId: document.branchId, originalPurchaseInvoiceId: invoice.id,
      originalPurchaseInvoiceLineId: { in: document.lines.map(line => line.originalPurchaseInvoiceLineId) },
      purchaseReturn: { is: { status: { not: 'CANCELLED' as const } } }
    }
    const counts = await tx.purchaseReturnLine.groupBy({
      by: ['originalPurchaseInvoiceLineId'], where, _count: { _all: true }
    })
    const countMap = new Map(counts.map(row => [row.originalPurchaseInvoiceLineId, row._count._all]))
    if (counts.some(row => row._count._all > 10000)) withinOriginalQuantities = false
    for (let offset = 0; withinOriginalQuantities && offset < document.lines.length; offset += 5) {
      const batch = document.lines.slice(offset, offset + 5)
      const expected = batch.reduce((sum, line) => sum + (countMap.get(line.originalPurchaseInvoiceLineId) ?? 0), 0)
      const rows = expected ? await tx.purchaseReturnLine.findMany({ where: {
        ...where, originalPurchaseInvoiceLineId: { in: batch.map(line => line.originalPurchaseInvoiceLineId) }
      }, select: { originalPurchaseInvoiceLineId: true, returnedQuantityScaled: true,
        returnedBaseQuantityScaled: true, grossAmountMinor: true, discountMinor: true,
        taxMinor: true, lineTotalMinor: true, status: true,
        purchaseReturn: { select: { status: true } } }, take: expected + 1 }) : []
      if (rows.length !== expected) { withinOriginalQuantities = false; break }
      const groups = new Map<string, typeof rows>()
      for (const row of rows) {
        const group = groups.get(row.originalPurchaseInvoiceLineId) ?? []
        group.push(row)
        groups.set(row.originalPurchaseInvoiceLineId, group)
      }
      for (const line of batch) {
      const source = sourceLines.get(line.originalPurchaseInvoiceLineId)
      const all = groups.get(line.originalPurchaseInvoiceLineId) ?? []
      if (!source || all.length !== (countMap.get(line.originalPurchaseInvoiceLineId) ?? 0)) {
        withinOriginalQuantities = false; break
      }
      const prior = all.reduce<PurchaseReturnMoney>((sum, row) => ({
        grossAmountMinor: sum.grossAmountMinor + row.grossAmountMinor,
        discountMinor: sum.discountMinor + row.discountMinor,
        taxMinor: sum.taxMinor + row.taxMinor,
        lineTotalMinor: sum.lineTotalMinor + row.lineTotalMinor
      }), { grossAmountMinor: 0n, discountMinor: 0n, taxMinor: 0n, lineTotalMinor: 0n })
      const remainingCheck = allocatePurchaseReturnMoney(source, prior, 0n)
      const adjusted = source.discountMinor !== 0n || source.taxMinor !== 0n
      if (!remainingCheck || (adjusted && all.filter(row => row.status !== 'POSTED' || row.purchaseReturn.status !== 'POSTED').length > 1) ||
        all.some(row => !isValidReturnMoney(row) || row.grossAmountMinor * source.invoicedQuantityScaled !==
          source.grossAmountMinor * row.returnedQuantityScaled)) {
        withinOriginalQuantities = false; break
      }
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
  }
  let currencyTotalsValid = false
  try {
    const totals = purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
    const sums = new Map<string, PurchaseReturnMoney>()
    let valid = document.lines.length > 0
    for (const line of document.lines) {
      if (!isValidReturnMoney(line) || line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor) valid = false
      const prior = sums.get(line.currencyCode)
      const next: PurchaseReturnMoney = {
        grossAmountMinor: (prior?.grossAmountMinor ?? 0n) + line.grossAmountMinor,
        discountMinor: (prior?.discountMinor ?? 0n) + line.discountMinor,
        taxMinor: (prior?.taxMinor ?? 0n) + line.taxMinor,
        lineTotalMinor: (prior?.lineTotalMinor ?? 0n) + line.lineTotalMinor
      }
      if (!isValidReturnMoney(next)) valid = false
      sums.set(line.currencyCode, next)
    }
    currencyTotalsValid = valid && sums.size === totals.length && totals.every(total => {
      const sum = sums.get(total.currencyCode)
      return !!sum && sum.grossAmountMinor.toString() === total.grossMinor &&
        sum.discountMinor.toString() === total.discountMinor && sum.taxMinor.toString() === total.taxMinor &&
        sum.lineTotalMinor.toString() === total.totalMinor
    })
  } catch {
    currencyTotalsValid = false
  }
  return { invoice, sourceInvoiceValid, sourceLinesValid,
    withinOriginalQuantities, currencyTotalsValid }
}

export async function inspectPurchaseReturnSourceEvidence(
  tx: Prisma.TransactionClient, document: PurchaseReturnIntegrityDocument
): Promise<PurchaseReturnSourceEvidence> {
  const { invoice: _, ...report } = await inspectPurchaseReturnSourceEvidenceWithInvoice(tx, document)
  return report
}
