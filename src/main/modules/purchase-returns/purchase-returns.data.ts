// src\main\modules\purchase-returns\purchase-returns.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPurchaseCurrency, isPurchaseNonnegativeInt64, isInventoryRecord } from
  '../../../shared/contracts/purchasing-validation'
import { isPurchaseReturnReason, isPurchaseReturnStatus, PURCHASE_RETURN_DISPOSITIONS } from
  '../../../shared/contracts/purchase-returns'
import type { PurchaseReturnRecord, PurchaseReturnSummary, PurchaseReturnLineRecord,
  PurchaseReturnCurrencyTotal } from '../../../shared/contracts/purchase-returns'

export const purchaseReturnSummarySelect = {
  id: true, returnCode: true, legalEntityId: true, branchId: true,
  originalPurchaseInvoiceId: true, supplierPartyId: true,
  status: true, reason: true, returnDate: true,
  expectedLineCount: true, postedLineCount: true, version: true,
  createdAt: true, updatedAt: true
} as const satisfies Prisma.PurchaseReturnSelect

type SummaryRow = Prisma.PurchaseReturnGetPayload<{
  select: typeof purchaseReturnSummarySelect
}>
type ReturnWithLines = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>
type ReturnLine = ReturnWithLines['lines'][number]

export function purchaseReturnSummary(row: SummaryRow): PurchaseReturnSummary {
  return {
    id: row.id, returnCode: row.returnCode,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    supplierPartyId: row.supplierPartyId,
    originalPurchaseInvoiceId: row.originalPurchaseInvoiceId,
    status: row.status, reason: row.reason, returnDate: row.returnDate.toISOString(),
    expectedLineCount: row.expectedLineCount, postedLineCount: row.postedLineCount,
    version: row.version, createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

export function purchaseReturnCurrencyTotals(
  value: Prisma.JsonValue | null
): readonly PurchaseReturnCurrencyTotal[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) {
    throw new RpcFault('CONFLICT')
  }
  const totals: PurchaseReturnCurrencyTotal[] = []
  for (const row of value) {
    if (!isInventoryRecord(row) || !isPurchaseCurrency(row.currencyCode) ||
      !isPurchaseNonnegativeInt64(row.grossMinor) ||
      !isPurchaseNonnegativeInt64(row.taxMinor) ||
      !isPurchaseNonnegativeInt64(row.discountMinor) ||
      !isPurchaseNonnegativeInt64(row.totalMinor) ||
      row.grossMinor !== row.totalMinor || row.taxMinor !== '0' ||
      row.discountMinor !== '0') throw new RpcFault('CONFLICT')
    totals.push({ currencyCode: row.currencyCode, grossMinor: row.grossMinor,
      discountMinor: row.discountMinor, taxMinor: row.taxMinor,
      totalMinor: row.totalMinor })
  }
  if (new Set(totals.map((item) => item.currencyCode)).size !== totals.length) {
    throw new RpcFault('CONFLICT')
  }
  return totals.sort((a, b) => a.currencyCode.localeCompare(b.currencyCode))
}

function purchaseReturnLineRecord(line: ReturnLine): PurchaseReturnLineRecord {
  if (!isPurchaseReturnReason(line.reason) || !isPurchaseCurrency(line.currencyCode) ||
    !PURCHASE_RETURN_DISPOSITIONS.some((value) => value === line.disposition) ||
    line.returnedQuantityScaled <= 0n || line.returnedBaseQuantityScaled <= 0n ||
    line.lineTotalMinor < 0n || line.lineTotalMinor !== line.grossAmountMinor -
      line.discountMinor + line.taxMinor ||
    line.originalInvoiceCurrencyCode !== line.currencyCode) {
    throw new RpcFault('CONFLICT')
  }
  return {
    id: line.id, lineKey: line.lineKey, lineNumber: line.lineNumber,
    originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId,
    warehouseId: line.warehouseId, status: line.status,
    reason: line.reason, disposition: line.disposition,
    productId: line.productId, productVariantId: line.productVariantId,
    productNameSnapshot: line.productNameSnapshot, unitId: line.unitId,
    unitOwnerKey: line.unitOwnerKey, currencyCode: line.currencyCode,
    returnedQuantityScaled: line.returnedQuantityScaled.toString(),
    returnedBaseQuantityScaled: line.returnedBaseQuantityScaled.toString(),
    quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    originalUnitPriceScaled: line.originalUnitPriceScaled.toString(),
    returnUnitPriceScaled: line.returnUnitPriceScaled.toString(),
    unitPriceScale: line.unitPriceScale,
    grossAmountMinor: line.grossAmountMinor.toString(),
    discountMinor: line.discountMinor.toString(), taxMinor: line.taxMinor.toString(),
    lineTotalMinor: line.lineTotalMinor.toString(), version: line.version
  }
}

export function purchaseReturnRecord(row: ReturnWithLines): PurchaseReturnRecord {
  if (!isPurchaseReturnStatus(row.status) || !isPurchaseReturnReason(row.reason) ||
    row.expectedLineCount < 1 || row.expectedLineCount > 100 ||
    row.lines.length !== row.expectedLineCount ||
    row.postedLineCount < 0 || row.postedLineCount > row.expectedLineCount ||
    (row.status === 'DRAFT' && row.postedLineCount !== 0) ||
    (row.status === 'POSTED' && row.postedLineCount !== row.expectedLineCount)) {
    throw new RpcFault('CONFLICT')
  }
  const lines = [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber)
    .map(purchaseReturnLineRecord)
  const totals = purchaseReturnCurrencyTotals(row.currencyTotalsSnapshot)
  const sums = new Map<string, bigint>()
  for (const item of lines) {
    const next = (sums.get(item.currencyCode) ?? 0n) + BigInt(item.lineTotalMinor)
    if (next > 9_223_372_036_854_775_807n) throw new RpcFault('CONFLICT')
    sums.set(item.currencyCode, next)
  }
  if (sums.size !== totals.length || totals.some((item) =>
    sums.get(item.currencyCode)?.toString() !== item.totalMinor)) {
    throw new RpcFault('CONFLICT')
  }
  return {
    ...purchaseReturnSummary(row), description: row.description,
    supplierNameSnapshot: row.supplierNameSnapshot,
    requiresApproval: row.requiresApproval, requiresStockIssue: row.requiresStockIssue,
    currencyTotals: totals, lines
  }
}
