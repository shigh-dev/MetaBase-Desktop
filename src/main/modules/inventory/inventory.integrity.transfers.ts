// src/main/modules/inventory/inventory.integrity.transfers.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { InventoryIntegrityRequest, InventoryIntegrityIssue } from '../../../shared/contracts/inventory-integrity'

export interface TransferIntegrityReport {
  readonly complete: boolean
  readonly scanned: number
  readonly issues: readonly InventoryIntegrityIssue[]
}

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
      orderBy: { id: 'asc' }, take: request.maxTransferEvents + 1 }),
    tx.stockTransferReceipt.findMany({ where: { ...scope, status: 'POSTED' },
      select: { id: true, eventId: true, stockTransferId: true, receiptLineKey: true,
        sourceShipmentId: true, acceptedQuantityScaled: true,
        destinationStockMovementId: true }, orderBy: { id: 'asc' },
      take: request.maxTransferEvents + 1 })
  ])
  const total = shipments.length + receipts.length
  if (shipments.length > request.maxTransferEvents ||
    receipts.length > request.maxTransferEvents || total > request.maxTransferEvents) {
    return { complete: false, scanned: request.maxTransferEvents,
      issues: [{ code: 'TRANSFER_EVENTS_TRUNCATED',
        resourceType: 'STOCK_TRANSFER_SHIPMENT', resourceId: null }] }
  }
  const issues: InventoryIntegrityIssue[] = []
  const ids = [...new Set([
    ...shipments.map(row => row.sourceStockMovementId),
    ...receipts.map(row => row.destinationStockMovementId)
  ].filter((id): id is string => id !== null))]
  const movements = new Map<string, {
    id: string; sourceDocumentId: string; sourceEventId: string; sourceLineKey: string;
    movementType: string; quantityDeltaScaled: bigint
  }>()
  for (let offset = 0; offset < ids.length; offset += 200) {
    const rows = await tx.stockMovement.findMany({
      where: { ...scope, id: { in: ids.slice(offset, offset + 200) } },
      select: { id: true, sourceDocumentId: true, sourceEventId: true,
        sourceLineKey: true, movementType: true, quantityDeltaScaled: true }
    })
    for (const row of rows) movements.set(row.id, row)
  }

  for (const shipment of shipments) {
    const movement = shipment.sourceStockMovementId
      ? movements.get(shipment.sourceStockMovementId) : undefined
    if (!movement || movement.sourceDocumentId !== shipment.stockTransferId ||
      movement.sourceEventId !== shipment.eventId || movement.sourceLineKey !== shipment.shipmentLineKey ||
      movement.movementType !== 'TRANSFER_ISSUE' ||
      movement.quantityDeltaScaled !== -shipment.quantityScaled) {
      issues.push({ code: 'TRANSFER_SHIPMENT_WITHOUT_MOVEMENT',
        resourceType: 'STOCK_TRANSFER_SHIPMENT', resourceId: shipment.id })
    }
  }
  for (const receipt of receipts) {
    const movement = receipt.destinationStockMovementId
      ? movements.get(receipt.destinationStockMovementId) : undefined
    if (!movement || movement.sourceDocumentId !== receipt.stockTransferId ||
      movement.sourceEventId !== receipt.eventId || movement.sourceLineKey !== receipt.receiptLineKey ||
      movement.movementType !== 'TRANSFER_RECEIPT' ||
      movement.quantityDeltaScaled !== receipt.acceptedQuantityScaled) {
      issues.push({ code: 'TRANSFER_RECEIPT_WITHOUT_MOVEMENT',
        resourceType: 'STOCK_TRANSFER_RECEIPT', resourceId: receipt.id })
    }
  }
  return { complete: issues.length <= 100, scanned: total, issues: issues.slice(0, 100) }
}
