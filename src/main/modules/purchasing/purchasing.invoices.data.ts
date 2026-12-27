// src/main/modules/purchasing/purchasing.invoices.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPurchaseCurrency, isPurchaseNonnegativeInt64,
  isInventoryRecord } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseInvoiceRecord, PurchaseInvoiceSummary,
  PurchaseInvoiceLineRecord } from '../../../shared/contracts/purchase-invoices'

export const purchaseInvoiceSummarySelect = {
  id: true, invoiceCode: true, status: true,
  legalEntityId: true, branchId: true, purchaseOrderId: true,
  supplierPartyId: true, supplierNameSnapshot: true, expectedLineCount: true, version: true,
  invoiceDate: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.PurchaseInvoiceSelect

type SummaryRow = Prisma.PurchaseInvoiceGetPayload<{
  select: typeof purchaseInvoiceSummarySelect
}>
type InvoiceWithLines = Prisma.PurchaseInvoiceGetPayload<{ include: { lines: true } }>
type InvoiceLine = InvoiceWithLines['lines'][number]

export function purchaseInvoiceSummary(row: SummaryRow): PurchaseInvoiceSummary {
  return {
    id: row.id, invoiceCode: row.invoiceCode, status: row.status,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    purchaseOrderId: row.purchaseOrderId, supplierPartyId: row.supplierPartyId,
    supplierName: row.supplierNameSnapshot,
    expectedLineCount: row.expectedLineCount, version: row.version,
    invoiceDate: row.invoiceDate.toISOString(), createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

export function invoiceCurrencyTotals(
  value: Prisma.JsonValue | null
): PurchaseInvoiceRecord['currencyTotals'] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2) {
    throw new RpcFault('CONFLICT')
  }
  const totals: Array<PurchaseInvoiceRecord['currencyTotals'][number]> = []
  for (const item of value) {
    if (!isInventoryRecord(item) || !isPurchaseCurrency(item.currencyCode) ||
      !isPurchaseNonnegativeInt64(item.grossMinor) ||
      !isPurchaseNonnegativeInt64(item.taxMinor) ||
      !isPurchaseNonnegativeInt64(item.discountMinor) ||
      !isPurchaseNonnegativeInt64(item.totalMinor) ||
      (item.laborFeeMinor !== undefined && (!isPurchaseNonnegativeInt64(item.laborFeeMinor) || item.laborFeeMinor === '0')) ||
      BigInt(item.discountMinor) > BigInt(item.grossMinor) ||
      BigInt(item.totalMinor) !== BigInt(item.grossMinor) - BigInt(item.discountMinor) + BigInt(item.taxMinor) + BigInt(typeof item.laborFeeMinor === 'string' ? item.laborFeeMinor : '0')) throw new RpcFault('CONFLICT')
    totals.push({ currencyCode: item.currencyCode, grossMinor: item.grossMinor,
      taxMinor: item.taxMinor, discountMinor: item.discountMinor,
      totalMinor: item.totalMinor, ...(typeof item.laborFeeMinor === 'string' ? { laborFeeMinor: item.laborFeeMinor } : {}) })
  }
  if (new Set(totals.map((item) => item.currencyCode)).size !== totals.length) {
    throw new RpcFault('CONFLICT')
  }
  return totals.sort((a, b) => a.currencyCode.localeCompare(b.currencyCode))
}

function invoiceLineRecord(row: InvoiceLine): PurchaseInvoiceLineRecord {
  if (!isPurchaseCurrency(row.currencyCode)) throw new RpcFault('CONFLICT')
  return {
    id: row.id, lineKey: row.lineKey, lineNumber: row.lineNumber,
    goodsReceiptId: row.goodsReceiptId, goodsReceiptLineId: row.goodsReceiptLineId,
    purchaseOrderLineId: row.purchaseOrderLineId,
    productId: row.productId, productVariantId: row.productVariantId,
    productName: row.productNameSnapshot, productCode: row.productCodeSnapshot,
    variantName: row.variantNameSnapshot, unitName: row.unitNameSnapshot, unitCode: row.unitCodeSnapshot,
    unitId: row.unitId, currencyCode: row.currencyCode,
    invoicedQuantityScaled: row.invoicedQuantityScaled.toString(),
    invoicedBaseQuantityScaled: row.invoicedBaseQuantityScaled.toString(),
    quantityScale: row.quantityScale, baseQuantityScale: row.baseQuantityScale,
    unitPriceScaled: row.unitPriceScaled.toString(), unitPriceScale: row.unitPriceScale,
    grossAmountMinor: row.grossAmountMinor.toString(),
    taxMinor: row.taxMinor.toString(), discountMinor: row.discountMinor.toString(),
    lineTotalMinor: row.lineTotalMinor.toString()
  }
}

export function purchaseInvoiceRecord(row: InvoiceWithLines): PurchaseInvoiceRecord {
  if (row.source !== 'GOODS_RECEIPT' || !['DRAFT', 'APPROVED', 'POSTED'].includes(row.status) ||
    row.expectedLineCount !== row.lines.length || row.lines.length === 0 ||
    row.postedLineCount !== (row.status === 'POSTED' ? row.expectedLineCount : 0) ||
    (row.status === 'POSTED' ? !row.postedAt || !row.postedById : !!row.postedAt || !!row.postedById) || !row.sourceEventId ||
    !row.lines.some(line=>line.goodsReceiptId===row.sourceEventId)||
    row.lines.some((line) => line.status !== row.status || !line.goodsReceiptId)) {
    throw new RpcFault('CONFLICT')
  }
  return {
    ...purchaseInvoiceSummary(row), source: 'GOODS_RECEIPT',
    goodsReceiptId: row.sourceEventId,
    supplierInvoiceNumber: row.supplierInvoiceNumber,
    supplierInvoiceDate: row.supplierInvoiceDate?.toISOString() ?? null,
    description: row.description,
    currencyTotals: invoiceCurrencyTotals(row.currencyTotalsSnapshot),
    lines: [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber).map(invoiceLineRecord)
  }
}
