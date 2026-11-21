// src\main\modules\purchasing\purchasing.invoices.integrity.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { isPurchaseCurrency, convertInventoryQuantityExact } from
  '../../../shared/contracts/purchasing-validation'
import { invoiceAmountForQuantity, calculatePurchaseInvoiceTotals } from
  './purchasing.invoices.totals'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import { checkPurchasePayableAccountReadiness } from './purchasing.payables.readiness'
import { auditPurchaseInvoiceDraftIntegrity } from './purchasing.financial.audit.verify'
import type { PurchaseFinancialIssue, PurchaseInvoiceIntegrityResult } from
  '../../../shared/contracts/purchasing-financial-integrity'

type Tx = Prisma.TransactionClient

export async function inspectPurchaseInvoiceIntegrity(
  tx: Tx, actor: PurchasingActor,
  invoice: Prisma.PurchaseInvoiceGetPayload<{ include: { lines: true } }>
): Promise<PurchaseInvoiceIntegrityResult> {
  const issues = new Set<PurchaseFinancialIssue>()
  const sourceReceiptId = invoice.sourceEventId
  if (invoice.status !== 'DRAFT') issues.add('UNSUPPORTED_INVOICE_STATUS')
  if (invoice.source !== 'GOODS_RECEIPT' || !sourceReceiptId ||
    !invoice.purchaseOrderId || !invoice.requiresApproval ||
    invoice.postedLineCount !== 0 || invoice.postedAt || invoice.approvedAt) {
    issues.add('INVOICE_SOURCE_INVALID')
  }
  if (invoice.lines.length === 0 || invoice.lines.length > 100 ||
    invoice.lines.length !== invoice.expectedLineCount) {
    issues.add('INVOICE_LINE_COUNT_MISMATCH')
  }
  const receipt = sourceReceiptId ? await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, id: sourceReceiptId,
    purchaseOrderId: invoice.purchaseOrderId ?? undefined,
    supplierPartyId: invoice.supplierPartyId
  }, include: { lines: true } }) : null
  const order = invoice.purchaseOrderId ? await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, id: invoice.purchaseOrderId,
    supplierPartyId: invoice.supplierPartyId
  }, include: { lines: true } }) : null
  if (!receipt || receipt.status !== 'POSTED' ||
    receipt.postedLineCount !== receipt.expectedLineCount || !receipt.approvalReference ||
    receipt.sourceEventId !== receipt.id) issues.add('INVOICE_SOURCE_RECEIPT_INVALID')
  if (!order || !['PARTIALLY_RECEIVED', 'RECEIVED'].includes(order.status) ||
    !order.approvalReference || !order.approvedAt) issues.add('INVOICE_SOURCE_ORDER_INVALID')
  const sourceLines = new Map(receipt?.lines.map((line) => [line.id, line]) ?? [])
  const orderLines = new Map(order?.lines.map((line) => [line.id, line]) ?? [])
  const rowKeys = new Set<string>()
  const lineIds = new Set<string>()
  const moneyLines: Array<{ currencyCode: string; quantityScaled: bigint;
    quantityScale: number; unitPriceScaled: bigint; unitPriceScale: number;
    grossMinor: bigint; taxMinor: bigint; discountMinor: bigint; lineTotalMinor: bigint }> = []
  for (const line of invoice.lines) {
    const source = line.goodsReceiptLineId ? sourceLines.get(line.goodsReceiptLineId) : undefined
    const orderLine = line.purchaseOrderLineId ? orderLines.get(line.purchaseOrderLineId) : undefined
    if (lineIds.has(line.id) || rowKeys.has(line.lineKey) ||
      line.status !== 'DRAFT' || line.goodsReceiptId !== sourceReceiptId ||
      line.purchaseOrderId !== invoice.purchaseOrderId ||
      line.requiresStockMovement || !line.isStockItem || line.isTaxIncluded ||
      !source || !orderLine || source.status !== 'POSTED' ||
      line.productId !== source.productId || line.productVariantId !== source.productVariantId ||
      line.unitId !== source.unitId || line.unitOwnerKey !== source.unitOwnerKey ||
      line.currencyCode !== source.currencyCode ||
      line.invoicedQuantityScaled !== source.acceptedQuantityScaled ||
      line.invoicedBaseQuantityScaled !== source.acceptedBaseQuantityScaled ||
      line.receivedQuantityScaled !== source.acceptedQuantityScaled ||
      line.quantityScale !== source.quantityScale ||
      line.baseQuantityScale !== source.baseQuantityScale ||
      line.conversionNumerator !== source.conversionNumerator ||
      line.conversionDenominator !== source.conversionDenominator ||
      line.purchaseOrderLineId !== source.purchaseOrderLineId ||
      !orderLine || orderLine.id !== source.purchaseOrderLineId ||
      orderLine.currencyCode !== line.currencyCode ||
      orderLine.unitPriceScaled !== line.unitPriceScaled ||
      orderLine.unitPriceScale !== line.unitPriceScale) {
      issues.add('INVOICE_SOURCE_LINE_MISMATCH')
    }
    lineIds.add(line.id)
    rowKeys.add(line.lineKey)
    if (!isPurchaseCurrency(line.currencyCode) || line.invoicedQuantityScaled <= 0n ||
      line.unitPriceScaled < 0n || line.discountMinor !== 0n ||
      line.taxMinor !== 0n || line.grossAmountMinor !== line.taxableAmountMinor ||
      line.grossAmountMinor !== line.lineTotalMinor) {
      issues.add('INVOICE_LINE_INVALID')
      continue
    }
    const base = convertInventoryQuantityExact({
      quantityScaled: line.invoicedQuantityScaled.toString(),
      quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    })
    if (base !== line.invoicedBaseQuantityScaled.toString()) {
      issues.add('INVOICE_LINE_INVALID')
    }
    const currency = await tx.currency.findFirst({ where: {
      code: line.currencyCode, status: 'ACTIVE'
    }, select: { minorUnits: true } })
    if (!currency) {
      issues.add('INVOICE_AMOUNT_MISMATCH')
      continue
    }
    try {
      const amount = invoiceAmountForQuantity({
        quantityScaled: line.invoicedQuantityScaled, quantityScale: line.quantityScale,
        unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale,
        currencyMinorUnits: currency.minorUnits
      })
      if (amount !== line.grossAmountMinor) issues.add('INVOICE_AMOUNT_MISMATCH')
    } catch {
      issues.add('INVOICE_AMOUNT_MISMATCH')
    }
    moneyLines.push({ currencyCode: line.currencyCode,
      quantityScaled: line.invoicedQuantityScaled, quantityScale: line.quantityScale,
      unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale,
      grossMinor: line.grossAmountMinor, taxMinor: line.taxMinor,
      discountMinor: line.discountMinor, lineTotalMinor: line.lineTotalMinor })
  }
  if (receipt && receipt.lines.length !== invoice.lines.length) {
    issues.add('INVOICE_SOURCE_LINE_MISMATCH')
  }
  const ledger = receipt ? await tx.stockMovement.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, sourceType: 'GOODS_RECEIPT',
    sourceEventId: receipt.id, sourceDocumentId: receipt.id,
    movementType: 'PURCHASE_RECEIPT'
  }, select: { sourceLineKey: true, quantityDeltaScaled: true,
    baseQuantityDeltaScaled: true }, take: 101 }) : []
  if (!receipt || ledger.length !== receipt.lines.length ||
    receipt.lines.some((line) => {
      const movements = ledger.filter((entry) => entry.sourceLineKey === line.lineKey)
      return movements.length !== 1 ||
        movements[0].quantityDeltaScaled !== line.acceptedQuantityScaled ||
        movements[0].baseQuantityDeltaScaled !== line.acceptedBaseQuantityScaled
    })) issues.add('INVOICE_SOURCE_LEDGER_MISMATCH')
  if (sourceReceiptId) {
    const duplicate = await tx.purchaseInvoiceLine.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, goodsReceiptId: sourceReceiptId,
      purchaseInvoiceId: { not: invoice.id },
      invoice: { is: { status: { notIn: ['CANCELLED', 'VOIDED'] } } }
    }, select: { id: true } })
    if (duplicate) issues.add('INVOICE_SOURCE_ALREADY_BILLED')
  }
  let currencyTotals: PurchaseInvoiceIntegrityResult['currencyTotals'] = []
  try {
    const calculated = calculatePurchaseInvoiceTotals(moneyLines)
    const stored = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
    if (calculated.length !== stored.length || calculated.some((row, index) =>
      row.currencyCode !== stored[index].currencyCode ||
      row.grossMinor !== stored[index].grossMinor ||
      row.discountMinor !== stored[index].discountMinor ||
      row.taxMinor !== stored[index].taxMinor ||
      row.totalMinor !== stored[index].totalMinor)) {
      issues.add('INVOICE_CURRENCY_TOTAL_MISMATCH')
    }
    currencyTotals = calculated.map((row) => ({ currencyCode: row.currencyCode,
      totalMinor: row.totalMinor }))
  } catch {
    issues.add('INVOICE_CURRENCY_TOTAL_MISMATCH')
  }
  const missing = await checkPurchasePayableAccountReadiness(tx, actor, {
    legalEntityId: invoice.legalEntityId, supplierPartyId: invoice.supplierPartyId,
    currencies: invoice.lines.map((line) => line.currencyCode)
  })
  if (missing.length !== 0) issues.add('INVOICE_ACCOUNT_NOT_READY')
  for (const issue of await auditPurchaseInvoiceDraftIntegrity(tx, actor, invoice)) {
    issues.add(issue)
  }
  return { invoiceId: invoice.id, status: invoice.status,
    valid: issues.size === 0, issues: [...issues].sort(),
    sourceReceiptId, payablesPosted: false, currencyTotals }
}
