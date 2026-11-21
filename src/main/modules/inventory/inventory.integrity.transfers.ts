import type { Prisma } from '../../../../generated/prisma/client'
import type { InventoryIntegrityRequest, InventoryIntegrityIssue } from '../../../shared/contracts/inventory-integrity'

export interface TransferIntegrityReport {
  readonly complete: boolean
  readonly scanned: number
  readonly issues: readonly InventoryIntegrityIssue[]
}

/** Only authorized warehouse-side transfer events are inspected; never expose other branches. */
export async function verifyInventoryWarehouseTransferEvents(
  tx: Prisma.TransactionClient, tenantId: string, request: InventoryIntegrityRequest
): Promise<TransferIntegrityReport> {
  const scope = { tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, warehouseId: request.warehouseId }
  const [shipments, receipts] = await Promise.all([
    tx.stockTransferShipment.findMany({ where: { ...scope,
      status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] } },
      select: { id: true, eventId: true, stockTransferId: true,
        shipmentLineKey: true, quantityScaled: true, sourceStockMovementId: true },
      take: request.maxTransferEvents + 1 }),
    tx.stockTransferReceipt.findMany({ where: { ...scope, status: 'POSTED' },
      select: { id: true, eventId: true, stockTransferId: true, receiptLineKey: true,
        sourceShipmentId: true, acceptedQuantityScaled: true,
        destinationStockMovementId: true }, take: request.maxTransferEvents + 1 })
  ])
  const total = shipments.length + receipts.length
  if (shipments.length > request.maxTransferEvents ||
    receipts.length > request.maxTransferEvents || total > request.maxTransferEvents) {
    return { complete: false, scanned: request.maxTransferEvents,
      issues: [{ code: 'TRANSFER_EVENTS_TRUNCATED',
        resourceType: 'STOCK_TRANSFER_SHIPMENT', resourceId: null }] }
  }
  const issues: InventoryIntegrityIssue[] = []
  for (const shipment of shipments) {
    const movement = await tx.stockMovement.findFirst({ where: {
      ...scope, id: shipment.sourceStockMovementId ?? undefined,
      sourceDocumentId: shipment.stockTransferId, sourceEventId: shipment.eventId,
      sourceLineKey: shipment.shipmentLineKey, movementType: 'TRANSFER_ISSUE',
      quantityDeltaScaled: -shipment.quantityScaled
    }, select: { id: true } })
    if (!shipment.sourceStockMovementId || !movement ||
      movement.id !== shipment.sourceStockMovementId) {
      issues.push({ code: 'TRANSFER_SHIPMENT_WITHOUT_MOVEMENT',
        resourceType: 'STOCK_TRANSFER_SHIPMENT', resourceId: shipment.id })
    }
  }
  for (const receipt of receipts) {
    const movement = await tx.stockMovement.findFirst({ where: {
      ...scope, id: receipt.destinationStockMovementId ?? undefined,
      sourceDocumentId: receipt.stockTransferId, sourceEventId: receipt.eventId,
      sourceLineKey: receipt.receiptLineKey, movementType: 'TRANSFER_RECEIPT',
      quantityDeltaScaled: receipt.acceptedQuantityScaled
    }, select: { id: true } })
    if (!receipt.destinationStockMovementId || !movement ||
      movement.id !== receipt.destinationStockMovementId) {
      issues.push({ code: 'TRANSFER_RECEIPT_WITHOUT_MOVEMENT',
        resourceType: 'STOCK_TRANSFER_RECEIPT', resourceId: receipt.id })
    }
    // Shipment may belong to a different branch. Do not read or reveal its details here.
  }
  return { complete: true, scanned: total, issues: issues.slice(0, 100) }
}
