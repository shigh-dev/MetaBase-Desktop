// src/main/modules/sales/sales.deliveries.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesDeliverySummary, SalesDeliveryRecord } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'

export const salesDeliverySummarySelect = {
  id: true, legalEntityId: true, branchId: true, warehouseId: true,
  salesOrderId: true, deliveryCode: true, status: true,
  expectedLineCount: true, version: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.DeliveryNoteSelect

type SummaryRow = Prisma.DeliveryNoteGetPayload<{ select: typeof salesDeliverySummarySelect }>
type WithLines = Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>

export function salesDeliverySummary(row: SummaryRow): SalesDeliverySummary {
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, salesOrderId: row.salesOrderId,
    deliveryCode: row.deliveryCode, status: row.status,
    expectedLineCount: row.expectedLineCount, version: row.version,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }
}

export function salesDeliveryRecord(row: WithLines): SalesDeliveryRecord {
  return { ...salesDeliverySummary(row), customerPartyId: row.customerPartyId, customerName: row.customerNameSnapshot,
    deliveryMethod: row.deliveryMethod,
    lines: [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber).map((line) => ({
      id: line.id, salesOrderLineId: line.salesOrderLineId, lineKey: line.lineKey,
      lineNumber: line.lineNumber, status: line.status,
      productId: line.productId, productVariantId: line.productVariantId,
      productName: line.productNameSnapshot, unitName: line.unitNameSnapshot ?? line.unitCodeSnapshot ?? undefined,
      unitId: line.unitId, quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      requestedQuantityScaled: line.requestedQuantityScaled.toString(),
      requestedBaseQuantityScaled: line.requestedBaseQuantityScaled.toString(),
      postedQuantityScaled: line.postedQuantityScaled.toString(), version: line.version
    })) }
}
