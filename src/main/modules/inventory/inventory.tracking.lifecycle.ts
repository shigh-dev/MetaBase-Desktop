import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { serialStateAfterMovement } from './inventory.tracking.policies'

export async function applyInventorySerialMovement(
  tx: Prisma.TransactionClient, draft: StockMovementDraft,
  posted: { id: string; eventId: string }
): Promise<void> {
  if (!draft.serialNumberId || draft.sourceType !== 'STOCK_TRANSFER' ||
    !['TRANSFER_ISSUE', 'TRANSFER_RECEIPT'].includes(draft.movementType)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const movement = await tx.stockMovement.findFirst({ where: {
    id: posted.id, tenantId: draft.tenantId, eventId: posted.eventId,
    sourceEventId: draft.sourceEventId, sourceDocumentId: draft.sourceDocumentId,
    sourceLineKey: draft.sourceLineKey, serialNumberId: draft.serialNumberId,
    movementType: draft.movementType
  }, select: { id: true } })
  if (!movement) throw new RpcFault('CONFLICT')
  const transfer = await tx.stockTransfer.findFirst({ where: {
    id: draft.sourceDocumentId, tenantId: draft.tenantId,
    legalEntityId: draft.legalEntityId,
    status: { in: ['APPROVED', 'PARTIALLY_SHIPPED', 'IN_TRANSIT',
      'PARTIALLY_RECEIVED', 'RECEIVED'] }
  }, select: { fromBranchId: true, fromWarehouseId: true,
    toBranchId: true, toWarehouseId: true } })
  if (!transfer) throw new RpcFault('INVALID_REQUEST')
  const receipt = draft.movementType === 'TRANSFER_RECEIPT'
  if (receipt) {
    if (transfer.toBranchId !== draft.branchId || transfer.toWarehouseId !== draft.warehouseId) {
      throw new RpcFault('CONFLICT')
    }
    const receiptSource = await tx.stockTransferReceipt.findFirst({ where: {
      tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
      stockTransferId: draft.sourceDocumentId, eventId: draft.sourceEventId,
      receiptLineKey: draft.sourceLineKey, serialNumberId: draft.serialNumberId,
      status: 'POSTED'
    }, select: { id: true } })
    if (!receiptSource) throw new RpcFault('INVALID_REQUEST')
  } else {
    if (transfer.fromBranchId !== draft.branchId ||
      transfer.fromWarehouseId !== draft.warehouseId) throw new RpcFault('CONFLICT')
    const shipment = await tx.stockTransferShipment.findFirst({ where: {
      tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
      stockTransferId: draft.sourceDocumentId, eventId: draft.sourceEventId,
      shipmentLineKey: draft.sourceLineKey, serialNumberId: draft.serialNumberId,
      status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] }
    }, select: { id: true } })
    if (!shipment) throw new RpcFault('INVALID_REQUEST')
  }
  const serial = await tx.serialNumber.findFirst({ where: {
    id: draft.serialNumberId, tenantId: draft.tenantId,
    productId: draft.productId, productVariantId: draft.productVariantId
  }, select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
    warehouseId: true, storageLocationId: true, storageBinId: true,
    lotId: true, status: true, version: true, requiresVerification: true,
    isVerified: true, lastMovementId: true } })
  if (!serial || serial.lotId !== (draft.lotId ?? null) ||
    serial.legalEntityId !== draft.legalEntityId ||
    serial.branchId !== transfer.fromBranchId ||
    serial.warehouseId !== transfer.fromWarehouseId ||
    (!receipt && (serial.storageLocationId !== (draft.storageLocationId ?? null) ||
      serial.storageBinId !== (draft.storageBinId ?? null))) ||
    serial.lastMovementId === posted.id) throw new RpcFault('CONFLICT')
  const next = serialStateAfterMovement(
    serial.status, draft, !serial.requiresVerification || serial.isVerified
  )
  const result = await tx.serialNumber.updateMany({
    where: { id: serial.id, tenantId: serial.tenantId, version: serial.version,
      status: serial.status, lastMovementId: serial.lastMovementId },
    data: {
      status: next, lastMovementId: posted.id, lastMovementEventId: posted.eventId,
      lastMovementAt: new Date(), version: { increment: 1 },
      ...(receipt ? { branchId: draft.branchId, warehouseId: draft.warehouseId,
        storageLocationId: draft.storageLocationId ?? null,
        storageBinId: draft.storageBinId ?? null,
        receivedAt: new Date() } : { transferredAt: new Date(),
        storageLocationId: null, storageBinId: null })
    }
  })
  if (result.count !== 1) throw new RpcFault('CONFLICT')
}
