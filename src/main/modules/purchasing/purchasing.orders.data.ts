// src/main/modules/purchasing/purchasing.orders.data.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type {
  PurchaseOrderRecord, PurchaseOrderSummary, PurchaseOrderLineRecord
} from '../../../shared/contracts/purchase-orders'
import { isPurchaseCurrency, isPurchaseNonnegativeInt64,
  isInventoryRecord } from '../../../shared/contracts/purchasing-validation'

export const purchaseOrderSummarySelect = {
  id: true, orderCode: true, legalEntityId: true, branchId: true,
  supplierPartyId: true, receivingWarehouseId: true, status: true,
  orderDate: true, expectedDeliveryAt: true, expectedLineCount: true,
  version: true, createdAt: true, updatedAt: true,
  supplier: { select: { displayName: true } },
  receivingWarehouse: { select: { name: true } }
} as const satisfies Prisma.PurchaseOrderSelect

type SummaryRow = Omit<Prisma.PurchaseOrderGetPayload<{
  select: typeof purchaseOrderSummarySelect
}>, 'supplier' | 'receivingWarehouse'> & {
  supplier?: { displayName: string }; receivingWarehouse?: { name: string } | null
}
type OrderWithLines = Prisma.PurchaseOrderGetPayload<{
  include: { lines: true }
}>
type LineRow = OrderWithLines['lines'][number]

export function purchaseOrderSummary(row: SummaryRow): PurchaseOrderSummary {
  return {
    id: row.id, orderCode: row.orderCode, legalEntityId: row.legalEntityId,
    ...(row.supplier ? { supplierName: row.supplier.displayName } : {}),
    ...(row.receivingWarehouse !== undefined ? { warehouseName: row.receivingWarehouse?.name ?? null } : {}),
    branchId: row.branchId, supplierPartyId: row.supplierPartyId,
    receivingWarehouseId: row.receivingWarehouseId, status: row.status,
    orderDate: row.orderDate.toISOString(),
    expectedDeliveryAt: row.expectedDeliveryAt?.toISOString() ?? null,
    expectedLineCount: row.expectedLineCount, version: row.version,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}

function lineRecord(row: LineRow): PurchaseOrderLineRecord {
  if (!isPurchaseCurrency(row.currencyCode)) throw new RpcFault('CONFLICT')
  return {
    id: row.id, lineKey: row.lineKey, lineNumber: row.lineNumber,
    status: row.status, productId: row.productId,
    productVariantId: row.productVariantId,
    productNameSnapshot: row.productNameSnapshot, unitId: row.unitId,
    productCodeSnapshot: row.productCodeSnapshot, variantNameSnapshot: row.variantNameSnapshot,
    unitNameSnapshot: row.unitNameSnapshot, unitCodeSnapshot: row.unitCodeSnapshot,
    receivedQuantityScaled: row.receivedQuantityScaled.toString(),
    unitOwnerKey: row.unitOwnerKey, currencyCode: row.currencyCode,
    orderedQuantityScaled: row.orderedQuantityScaled.toString(),
    orderedBaseQuantityScaled: row.orderedBaseQuantityScaled.toString(),
    quantityScale: row.quantityScale, baseQuantityScale: row.baseQuantityScale,
    conversionNumerator: row.conversionNumerator.toString(),
    conversionDenominator: row.conversionDenominator.toString(),
    unitPriceScaled: row.unitPriceScaled.toString(),
    unitPriceScale: row.unitPriceScale,
    warehouseId:row.warehouseId,priceListId:row.priceListIdSnapshot,priceListItemIdSnapshot:row.priceListItemIdSnapshot,
    priceSelectionMode:row.priceSelectionMode==='LIST'||row.priceSelectionMode==='MANUAL'?row.priceSelectionMode:null,
    subtotalMinor: row.subtotalMinor?.toString() ?? null,
    lineTotalMinor: row.lineTotalMinor?.toString() ?? null,
    version: row.version
  }
}

function currencyTotals(snapshot: Prisma.JsonValue | null): PurchaseOrderRecord['currencyTotalsSnapshot'] {
  if (!Array.isArray(snapshot) || snapshot.length < 1 || snapshot.length > 2) {
    throw new RpcFault('CONFLICT')
  }
  const result: Array<{ currencyCode: string; subtotalMinor: string; totalMinor: string }> = []
  for (const row of snapshot) {
    if (!isInventoryRecord(row) || !isPurchaseCurrency(row.currencyCode) ||
      !isPurchaseNonnegativeInt64(row.subtotalMinor) ||
      !isPurchaseNonnegativeInt64(row.totalMinor)) throw new RpcFault('CONFLICT')
    result.push({ currencyCode: row.currencyCode,
      subtotalMinor: row.subtotalMinor, totalMinor: row.totalMinor })
  }
  if (new Set(result.map((row) => row.currencyCode)).size !== result.length) {
    throw new RpcFault('CONFLICT')
  }
  return result
}

export function purchaseOrderRecord(row: OrderWithLines): PurchaseOrderRecord {
  const summary = purchaseOrderSummary(row)
  if (row.lines.length !== row.expectedLineCount) throw new RpcFault('CONFLICT')
  return {
    ...summary, description: row.description,
    allowPartialDelivery: row.allowPartialDelivery,
    requireApproval: row.requireApproval,
    currencyTotalsSnapshot: currencyTotals(row.currencyTotalsSnapshot),
    lines: [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber)
      .map(lineRecord)
  }
}
