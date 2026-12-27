// src\main\modules\sales\sales.integrity.deliveries.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesIntegrityIssue, SalesIntegritySegment } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import type { SalesActor } from './sales.permission-definitions'

type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>
type Note = Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>

export async function inspectSalesDeliveries(
  tx: Prisma.TransactionClient, actor: SalesActor, order: Order, notes: readonly Note[]
): Promise<SalesIntegritySegment> {
  const issues: SalesIntegrityIssue[] = []
  if (order.deliveryNoteCount !== notes.length) issues.push('ORDER_DELIVERY_COUNT_MISMATCH')
  const sourceLines = new Map(order.lines.map((line) => [line.id, line]))
  const deliveredQuantities = new Map<string, bigint>()
  for (const note of notes) {
    if (note.salesOrderId !== order.id || note.customerPartyId !== order.customerPartyId ||
      note.tenantId !== actor.tenantId || note.legalEntityId !== order.legalEntityId ||
      note.branchId !== order.branchId ||
      note.expectedLineCount !== note.lines.length || note.lines.length === 0) {
      issues.push('DELIVERY_SOURCE_MISMATCH')
    }
    const keys = new Set<string>()
    for (const line of note.lines) {
      const original = line.salesOrderLineId ? sourceLines.get(line.salesOrderLineId) : null
      if (!original || (original.warehouseId??order.fulfillmentWarehouseId)!==note.warehouseId || keys.has(line.lineKey) || line.salesOrderId !== order.id ||
        line.productId !== original.productId ||
        line.productVariantId !== original.productVariantId ||
        line.unitId !== original.unitId ||
        line.quantityScale !== original.quantityScale ||
        line.baseQuantityScale !== original.baseQuantityScale ||
        line.requestedQuantityScaled <= 0n || line.requestedBaseQuantityScaled <= 0n ||
        line.deliveryNoteId !== note.id || line.warehouseId !== note.warehouseId) {
        issues.push('DELIVERY_LINE_MISMATCH')
      }
      keys.add(line.lineKey)
      if (original && note.status !== 'CANCELLED') {
        deliveredQuantities.set(original.id,
          (deliveredQuantities.get(original.id) ?? 0n) + line.requestedQuantityScaled)
      }
      if (note.status === 'POSTED') {
        const movements = await tx.stockMovement.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
          branchId: order.branchId, sourceType: 'DELIVERY_NOTE',
          sourceDocumentId: note.id, sourceLineKey: line.lineKey,
          movementType: 'SALES_ISSUE'
        }, select: { id: true, eventId: true, warehouseId: true,
          quantityDeltaScaled: true, baseQuantityDeltaScaled: true }, take: 2 })
        if (line.status !== 'POSTED' || line.postedQuantityScaled !== line.requestedQuantityScaled ||
          line.postedBaseQuantityScaled !== line.requestedBaseQuantityScaled ||
          movements.length !== 1 ||
          movements[0].id !== line.sourceStockMovementId ||
          movements[0].eventId !== line.sourceStockMovementEventId ||
          movements[0].warehouseId !== note.warehouseId ||
          movements[0].quantityDeltaScaled !== 0n - line.postedQuantityScaled ||
          movements[0].baseQuantityDeltaScaled !== 0n - line.postedBaseQuantityScaled) {
          issues.push('DELIVERY_MOVEMENT_MISMATCH')
        }
      }
    }
  }
  for (const line of order.lines) {
    if ((deliveredQuantities.get(line.id) ?? 0n) > line.orderedQuantityScaled) {
      issues.push('DELIVERY_QUANTITY_EXCEEDED')
    }
  }
  return { examined: notes.length, valid: issues.length === 0,
    issues: [...new Set(issues)] }
}
