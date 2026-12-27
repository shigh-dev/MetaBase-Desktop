import { isCurrencyCode } from '../../../shared/contracts/money'
// src\main\modules\sales\sales.integrity.orders.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesIntegrityIssue, SalesIntegritySegment } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import { convertInventoryQuantityExact, isInventoryRecord,
  isInventoryUnsignedInt64 } from '../../../shared/contracts/inventory-validation'

type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export function inspectSalesOrderIntegrity(order: Order): SalesIntegritySegment {
  const issues: SalesIntegrityIssue[] = []
  if (order.lines.length < 1 || order.lines.length !== order.expectedLineCount ||
    new Set(order.lines.map((line) => line.id)).size !== order.lines.length ||
    new Set(order.lines.map((line) => line.lineKey)).size !== order.lines.length) {
    issues.push('ORDER_LINE_COUNT_MISMATCH')
  }
  const byCurrency = new Map<string, bigint>()
  for (const line of order.lines) {
    const base = convertInventoryQuantityExact({
      quantityScaled: line.orderedQuantityScaled.toString(),
      quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    })
    if (line.orderedQuantityScaled <= 0n || line.orderedBaseQuantityScaled <= 0n ||
      base !== line.orderedBaseQuantityScaled.toString() ||
      line.productVariantId.length === 0 || !isCurrencyCode(line.currencyCode) || line.lineTotalMinor < 0n ||
      line.grossAmountMinor < 0n || line.taxMinor < 0n ||
      !(line.warehouseId??order.fulfillmentWarehouseId)||
      (line.priceSelectionMode==='LIST'&&(!line.priceListIdSnapshot||!line.priceListItemIdSnapshot))||
      (line.priceSelectionMode==='MANUAL'&&(line.priceListIdSnapshot!==null||line.priceListItemIdSnapshot!==null))||
      (line.priceSelectionMode!==null&&line.priceSelectionMode!=='LIST'&&line.priceSelectionMode!=='MANUAL')||
      line.discountMinor < 0n || line.lineTotalMinor !==
      line.grossAmountMinor - line.discountMinor + line.taxMinor ||
      line.salesOrderId !== order.id || line.tenantId !== order.tenantId ||
      line.legalEntityId !== order.legalEntityId || line.branchId !== order.branchId) {
      issues.push('ORDER_LINE_INVALID')
    }
    byCurrency.set(line.currencyCode,
      (byCurrency.get(line.currencyCode) ?? 0n) + line.grossAmountMinor)
  }
  if (order.status === 'DRAFT') {
    const totals = order.currencyTotalsSnapshot
    if (!Array.isArray(totals) || totals.length !== byCurrency.size ||
      totals.some((item) => !isInventoryRecord(item) ||
        typeof item.currencyCode !== 'string' ||
        !isInventoryUnsignedInt64(item.grossAmountMinor) ||
        !isInventoryUnsignedInt64(item.estimatedTotalMinor) ||
        item.grossAmountMinor !== item.estimatedTotalMinor ||
        BigInt(item.grossAmountMinor) !== byCurrency.get(item.currencyCode))) {
      issues.push('ORDER_CURRENCY_TOTAL_MISMATCH')
    }
  }
  return { examined: order.lines.length, valid: issues.length === 0,
    issues: [...new Set(issues)] }
}
