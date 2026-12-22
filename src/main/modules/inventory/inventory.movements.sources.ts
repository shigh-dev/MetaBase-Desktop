import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

export async function verifyInventoryMovementSource(
  tx: Prisma.TransactionClient,
  item: StockMovementDraft
): Promise<void> {
  if (item.sourceType !== 'STOCK_TRANSFER' ||
    !['TRANSFER_ISSUE', 'TRANSFER_RECEIPT'].includes(item.movementType)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (item.movementIndex !== 0 || item.reversesMovementId !== undefined ||
      item.reversalReasonCode !== undefined) throw new RpcFault('INVALID_REQUEST')

  const scope = { tenantId: item.tenantId, legalEntityId: item.legalEntityId }
  const transfer = await tx.stockTransfer.findFirst({
    where: { ...scope, id: item.sourceDocumentId },
    select: { id: true, fromBranchId: true, toBranchId: true,
      fromWarehouseId: true, toWarehouseId: true, status: true,
      requiresApproval: true, approvedById: true, approvedAt: true }
  })
  if (!transfer || !['APPROVED', 'PARTIALLY_SHIPPED', 'IN_TRANSIT',
    'PARTIALLY_RECEIVED', 'RECEIVED'].includes(transfer.status) ||
    (transfer.requiresApproval && (!transfer.approvedById || !transfer.approvedAt))) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (item.movementType === 'TRANSFER_ISSUE') {
    if (transfer.fromBranchId !== item.branchId || transfer.fromWarehouseId !== item.warehouseId) {
      throw new RpcFault('ACCESS_DENIED')
    }
    const shipment = await tx.stockTransferShipment.findFirst({
      where: { ...scope, stockTransferId: transfer.id, eventId: item.sourceEventId,
        shipmentLineKey: item.sourceLineKey, branchId: item.branchId, warehouseId: item.warehouseId },
      select: { id: true, status: true, stockTransferLineId: true, quantityScaled: true,
        quantityScale: true, baseQuantityScaled: true, baseQuantityScale: true,
        conversionNumerator: true, conversionDenominator: true, lotId: true,
        serialNumberId: true }
    })
    if (!shipment || !['POSTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status)) {
      throw new RpcFault('INVALID_REQUEST')
    }
    const line = await tx.stockTransferLine.findFirst({
      where: { ...scope, id: shipment.stockTransferLineId, stockTransferId: transfer.id },
      select: { productId: true, productVariantId: true, unitId: true,
        status: true, shippedQuantityScaled: true, receivedQuantityScaled: true }
    })
    if (!line || ['DRAFT', 'REJECTED', 'CANCELLED'].includes(line.status) ||
      line.shippedQuantityScaled < shipment.quantityScaled ||
      line.productId !== item.productId ||
      line.productVariantId !== item.productVariantId || line.unitId !== item.unitId ||
      shipment.lotId !== (item.lotId ?? null) ||
      shipment.serialNumberId !== (item.serialNumberId ?? null) ||
      -shipment.quantityScaled !== BigInt(item.quantityDeltaScaled) ||
      -shipment.baseQuantityScaled !== BigInt(item.baseQuantityDeltaScaled) ||
      shipment.quantityScale !== item.quantityScale ||
      shipment.baseQuantityScale !== item.baseQuantityScale ||
      shipment.conversionNumerator !== BigInt(item.conversionNumerator) ||
      shipment.conversionDenominator !== BigInt(item.conversionDenominator)) {
      throw new RpcFault('INVALID_REQUEST')
    }
    return
  }

  if (transfer.toBranchId !== item.branchId || transfer.toWarehouseId !== item.warehouseId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const receipt = await tx.stockTransferReceipt.findFirst({
    where: { ...scope, stockTransferId: transfer.id, eventId: item.sourceEventId,
      receiptLineKey: item.sourceLineKey, branchId: item.branchId, warehouseId: item.warehouseId },
    select: { id: true, status: true, stockTransferLineId: true,
      acceptedQuantityScaled: true, acceptedBaseQuantityScaled: true,
      quantityScale: true, baseQuantityScale: true,
      conversionNumerator: true, conversionDenominator: true,
      sourceShipmentId: true, sourceShipmentEventId: true, lotId: true, serialNumberId: true,
      physicallyReceivedQuantityScaled: true, expectedQuantityScaled: true,
      damagedQuantityScaled: true, rejectedQuantityScaled: true,
      qualityInspectionRequired: true, qualityInspectionPassed: true }
  })
  if (!receipt || receipt.status !== 'POSTED') throw new RpcFault('INVALID_REQUEST')
  const [line, shipment] = await Promise.all([
    tx.stockTransferLine.findFirst({
      where: { ...scope, id: receipt.stockTransferLineId, stockTransferId: transfer.id },
      select: { productId: true, productVariantId: true, unitId: true,
        status: true, shippedQuantityScaled: true, receivedQuantityScaled: true }
    }),
    tx.stockTransferShipment.findFirst({
      where: { ...scope, id: receipt.sourceShipmentId,
        stockTransferId: transfer.id, stockTransferLineId: receipt.stockTransferLineId },
      select: { id: true, status: true, eventId: true, shipmentLineKey: true,
        sourceStockMovementId: true, sourceStockMovementEventId: true, quantityScaled: true,
        baseQuantityScaled: true, quantityScale: true, baseQuantityScale: true }
    })
  ])
  if (!line || !shipment || receipt.sourceShipmentEventId !== shipment.eventId ||
    !shipment.sourceStockMovementId || !shipment.sourceStockMovementEventId || !['POSTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status) ||
    ['DRAFT', 'REJECTED', 'CANCELLED'].includes(line.status) ||
    receipt.acceptedQuantityScaled <= 0n || receipt.physicallyReceivedQuantityScaled < 0n ||
    receipt.damagedQuantityScaled < 0n || receipt.rejectedQuantityScaled < 0n ||
    receipt.expectedQuantityScaled < receipt.physicallyReceivedQuantityScaled ||
    receipt.acceptedQuantityScaled + receipt.damagedQuantityScaled +
      receipt.rejectedQuantityScaled > receipt.physicallyReceivedQuantityScaled ||
    (receipt.qualityInspectionRequired && receipt.qualityInspectionPassed !== true) ||
    line.receivedQuantityScaled < receipt.acceptedQuantityScaled ||
    line.productId !== item.productId || line.productVariantId !== item.productVariantId ||
    line.unitId !== item.unitId || receipt.lotId !== (item.lotId ?? null) ||
    receipt.serialNumberId !== (item.serialNumberId ?? null) ||
    receipt.acceptedQuantityScaled !== BigInt(item.quantityDeltaScaled) ||
    receipt.acceptedBaseQuantityScaled !== BigInt(item.baseQuantityDeltaScaled) ||
    receipt.quantityScale !== item.quantityScale ||
    receipt.baseQuantityScale !== item.baseQuantityScale ||
    receipt.conversionNumerator !== BigInt(item.conversionNumerator) ||
    receipt.conversionDenominator !== BigInt(item.conversionDenominator)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const postedIssue = await tx.stockMovement.findFirst({
    where: { tenantId: item.tenantId, legalEntityId: item.legalEntityId,
      branchId: transfer.fromBranchId, warehouseId: transfer.fromWarehouseId,
      sourceType: 'STOCK_TRANSFER', movementType: 'TRANSFER_ISSUE',
      sourceDocumentId: transfer.id, stockTransferId: transfer.id, sourceEventId: shipment.eventId,
      sourceLineKey: shipment.shipmentLineKey, id: shipment.sourceStockMovementId,
      eventId: shipment.sourceStockMovementEventId, productId: item.productId,
      productVariantId: item.productVariantId, unitId: item.unitId,
      quantityDeltaScaled: -shipment.quantityScaled, baseQuantityDeltaScaled: -shipment.baseQuantityScaled,
      quantityScale: shipment.quantityScale, baseQuantityScale: shipment.baseQuantityScale },
    select: { id: true }
  })
  if (!postedIssue) throw new RpcFault('CONFLICT')
  const postedReceipts = await tx.stockTransferReceipt.findMany({
    where: { tenantId: item.tenantId, legalEntityId: item.legalEntityId,
      sourceShipmentId: shipment.id, status: 'POSTED' },
    select: { acceptedQuantityScaled: true }, take: 1001
  })
  if (postedReceipts.length > 1000 ||
      postedReceipts.reduce((sum, row) => sum + row.acceptedQuantityScaled, 0n) > shipment.quantityScaled) {
    throw new RpcFault('CONFLICT')
  }
}
