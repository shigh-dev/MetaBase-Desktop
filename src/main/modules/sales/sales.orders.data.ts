// src\main\modules\sales\sales.orders.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isInventoryRecord, isInventoryUnsignedInt64 } from '../../../shared/contracts/inventory-validation'
import { calculateSalesDraftTotals } from '../../../shared/contracts/sales/sales-draft-totals'
import { isSalesCurrency } from '../../../shared/contracts/sales/sales-validation'
import type { SalesDraftCurrencyTotal } from '../../../shared/contracts/sales/sales-draft-totals'
import type { SalesOrderRecord, SalesOrderSummary, SalesOrderLineRecord } from '../../../shared/contracts/sales/sales-orders'

export const salesOrderSummarySelect = {
  id: true, orderCode: true, legalEntityId: true, branchId: true,
  customerPartyId: true, fulfillmentWarehouseId: true, status: true,
  orderDate: true, expectedLineCount: true, version: true,
  createdAt: true, updatedAt: true
} as const satisfies Prisma.SalesOrderSelect

type SummaryRow = Prisma.SalesOrderGetPayload<{ select: typeof salesOrderSummarySelect }>
type OrderWithLines = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>
type LineRow = OrderWithLines['lines'][number]

export function salesOrderSummary(row: SummaryRow): SalesOrderSummary {
  return {
    id: row.id, orderCode: row.orderCode,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    customerPartyId: row.customerPartyId,
    fulfillmentWarehouseId: row.fulfillmentWarehouseId, status: row.status,
    orderDate: row.orderDate.toISOString(), expectedLineCount: row.expectedLineCount,
    version: row.version, createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

type OrderPriceLists = ReadonlyMap<string, { id: string; name: string }>

export async function readOrderPriceLists(tx: Prisma.TransactionClient, order: OrderWithLines): Promise<OrderPriceLists> {
  const ids = [...new Set(order.lines.flatMap(line => line.priceListItemIdSnapshot ? [line.priceListItemIdSnapshot] : []))]
  if (!ids.length) return new Map()
  const items = await tx.priceListItem.findMany({
    where: { tenantId: order.tenantId, id: { in: ids } },
    select: { id: true, priceListId: true, productId: true, productVariantId: true,
      unitId: true, unitOwnerKey: true, currencyCode: true,
      priceList: { select: { name: true, legalEntityId: true } } }
  })
  const byId = new Map(items.map(item => [item.id, item]))
  const lists = new Map<string, { id: string; name: string }>()
  for (const line of order.lines) {
    const item = line.priceListItemIdSnapshot ? byId.get(line.priceListItemIdSnapshot) : undefined
    if (item && (!line.priceListIdSnapshot || item.priceListId===line.priceListIdSnapshot) && item.productId === line.productId &&
      (item.productVariantId === null || item.productVariantId === line.productVariantId) &&
      item.unitId === line.unitId && item.unitOwnerKey === line.unitOwnerKey && item.currencyCode === line.currencyCode &&
      (item.priceList.legalEntityId === null || item.priceList.legalEntityId === order.legalEntityId)) {
      lists.set(line.id, { id: item.priceListId, name: item.priceList.name })
    }
  }
  return lists
}

function lineRecord(row: LineRow, priceLists: OrderPriceLists): SalesOrderLineRecord {
  if (!isSalesCurrency(row.currencyCode)) throw new RpcFault('CONFLICT')
  return {
    id: row.id, lineKey: row.lineKey, lineNumber: row.lineNumber,
    status: row.status, productId: row.productId,
    productVariantId: row.productVariantId,
    productNameSnapshot: row.productNameSnapshot,
    unitId: row.unitId, unitOwnerKey: row.unitOwnerKey,
    currencyCode: row.currencyCode,
    orderedQuantityScaled: row.orderedQuantityScaled.toString(),
    orderedBaseQuantityScaled: row.orderedBaseQuantityScaled.toString(),
    quantityScale: row.quantityScale, baseQuantityScale: row.baseQuantityScale,
    conversionNumerator: row.conversionNumerator.toString(),
    conversionDenominator: row.conversionDenominator.toString(),
    unitPriceScaled: row.unitPriceScaled.toString(), unitPriceScale: row.unitPriceScale,
    grossAmountMinor: row.grossAmountMinor.toString(),
    lineTotalMinor: row.lineTotalMinor.toString(),
    priceListId: row.priceListIdSnapshot ?? priceLists.get(row.id)?.id ?? null,
    warehouseId: row.warehouseId,
    priceSelectionMode: row.priceSelectionMode === 'LIST' || row.priceSelectionMode === 'MANUAL' ? row.priceSelectionMode : null,
    priceListName: priceLists.get(row.id)?.name ?? null,
    priceListItemIdSnapshot: row.priceListItemIdSnapshot,
    version: row.version
  }
}

function draftCurrencyTotals(value: Prisma.JsonValue | null): SalesDraftCurrencyTotal[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) {
    throw new RpcFault('CONFLICT')
  }
  const totals: SalesDraftCurrencyTotal[] = []
  for (const item of value) {
    if (!isInventoryRecord(item) || !isSalesCurrency(item.currencyCode) ||
      item.taxCalculationStatus !== 'PENDING' ||
      !isInventoryUnsignedInt64(item.grossAmountMinor) ||
      !isInventoryUnsignedInt64(item.estimatedTotalMinor) ||
      item.grossAmountMinor !== item.estimatedTotalMinor) throw new RpcFault('CONFLICT')
    totals.push({
      currencyCode: item.currencyCode,
      grossAmountMinor: item.grossAmountMinor,
      estimatedTotalMinor: item.estimatedTotalMinor,
      taxCalculationStatus: 'PENDING'
    })
  }
  if (new Set(totals.map((row) => row.currencyCode)).size !== totals.length) {
    throw new RpcFault('CONFLICT')
  }
  return totals
}

export function salesOrderRecord(row: OrderWithLines, priceLists: OrderPriceLists = new Map()): SalesOrderRecord {
  const summary = salesOrderSummary(row)
  if (row.status !== 'DRAFT') throw new RpcFault('INVALID_REQUEST')
  if (!isInventoryRecord(row.taxSummarySnapshot) ||
    row.taxSummarySnapshot.calculationStatus !== 'PENDING' ||
    row.taxSummarySnapshot.finalTaxDetermined !== false) throw new RpcFault('CONFLICT')
  if (row.lines.length !== row.expectedLineCount) throw new RpcFault('CONFLICT')
  const lines = [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber).map(line => lineRecord(line, priceLists))
  const storedTotals = draftCurrencyTotals(row.currencyTotalsSnapshot)
  const calculatedTotals = calculateSalesDraftTotals(lines.map((line) => ({
    currencyCode: line.currencyCode, subtotalMinor: line.grossAmountMinor
  })))
  if (!calculatedTotals || calculatedTotals.length !== storedTotals.length ||
    calculatedTotals.some((total, index) =>
      total.currencyCode !== storedTotals[index].currencyCode ||
      total.grossAmountMinor !== storedTotals[index].grossAmountMinor)) {
    throw new RpcFault('CONFLICT')
  }
  return {
    ...summary,
    description: row.description,
    requestedDeliveryAt: row.requestedDeliveryAt?.toISOString() ?? null,
    allowPartialDelivery: row.allowPartialDelivery,
    requiresApproval: row.requiresApproval,
    requiresCreditCheck: row.requiresCreditCheck,
    taxCalculationStatus: 'PENDING',
    currencyTotalsSnapshot: storedTotals,
    lines
  }
}
