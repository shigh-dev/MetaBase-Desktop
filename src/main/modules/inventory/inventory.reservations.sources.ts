import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isInventoryEventKey, isInventoryUuid,
  isInventoryPositiveInt64 } from '../../../shared/contracts/inventory-validation'
import type { InventoryStockIdentity } from '../../../shared/contracts/inventory-validation'

export interface TransferHoldSource extends InventoryStockIdentity {
  readonly tenantId: string
  readonly sourceDocumentId: string
  readonly sourceLineKey: string
  readonly sourceEventId: string
  readonly quantityScaled: string
  readonly baseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
}

/** Read source header+line inside same serializable transaction; no unsigned source commands. */
export async function verifyInventoryTransferHoldSource(
  tx: Prisma.TransactionClient, request: TransferHoldSource,
  kind: 'reservation' | 'allocation'
): Promise<{ transferLineId: string }> {
  if (!isInventoryUuid(request.sourceDocumentId) || !isInventoryEventKey(request.sourceLineKey) ||
    !isInventoryEventKey(request.sourceEventId) ||
    !isInventoryPositiveInt64(request.quantityScaled) ||
    !isInventoryPositiveInt64(request.baseQuantityScaled) ||
    request.serialNumberId) throw new RpcFault('INVALID_REQUEST')
  const transfer = await tx.stockTransfer.findFirst({
    where: { tenantId: request.tenantId, legalEntityId: request.legalEntityId,
      fromBranchId: request.branchId, fromWarehouseId: request.warehouseId,
      id: request.sourceDocumentId, status: 'APPROVED' },
    select: { id: true, requiresApproval: true, approvedAt: true, approvedById: true,
      fromBranchId: true, fromWarehouseId: true, allowPartialShipment: true }
  })
  if (!transfer || (transfer.requiresApproval && (!transfer.approvedAt || !transfer.approvedById))) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const line = await tx.stockTransferLine.findFirst({
    where: { tenantId: request.tenantId, legalEntityId: request.legalEntityId,
      stockTransferId: transfer.id, lineKey: request.sourceLineKey,
      status: { in: ['APPROVED', 'ALLOCATED'] } },
    select: { id: true, productId: true, productVariantId: true,
      unitId: true, unitOwnerKey: true, quantityScale: true, baseQuantityScale: true,
      approvedQuantityScaled: true, approvedBaseQuantityScaled: true,
      shippedQuantityScaled: true, allocatedQuantityScaled: true,
      conversionNumerator: true, conversionDenominator: true,
      requiresLotTracking: true, requiresSerialTracking: true, sourceLotId: true }
  })
  if (!line || line.productId !== request.productId ||
    line.productVariantId !== request.productVariantId ||
    line.unitId !== request.unitId || line.quantityScale !== request.quantityScale ||
    line.baseQuantityScale !== request.baseQuantityScale ||
    line.conversionNumerator !== BigInt(request.conversionNumerator) ||
    line.conversionDenominator !== BigInt(request.conversionDenominator) ||
    !line.approvedQuantityScaled || !line.approvedBaseQuantityScaled ||
    line.shippedQuantityScaled !== 0n || line.allocatedQuantityScaled !== 0n ||
    line.requiresSerialTracking ||
    (line.sourceLotId !== null && line.sourceLotId !== (request.lotId ?? null)) ||
    (line.requiresLotTracking && !request.lotId) ||
    (!transfer.allowPartialShipment && BigInt(request.quantityScaled) !== line.approvedQuantityScaled) ||
    BigInt(request.quantityScaled) > line.approvedQuantityScaled ||
    BigInt(request.baseQuantityScaled) > line.approvedBaseQuantityScaled) {
    throw new RpcFault('CONFLICT')
  }
  const unit = await tx.unit.findFirst({
    where: { id: request.unitId, ownerKey: line.unitOwnerKey, status: 'ACTIVE' },
    select: { tenantId: true }
  })
  if (!unit || (unit.tenantId !== null && unit.tenantId !== request.tenantId)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const expectedEvent = `stock-transfer:${line.id}:${kind}`
  if (request.sourceEventId !== expectedEvent) throw new RpcFault('INVALID_REQUEST')
  // A source line can have exactly one active hold representation. The phase C
  // projector sums BOTH tables, so dual representation would double-count stock.
  const [existingReservations, existingAllocations] = await Promise.all([
    tx.stockReservation.count({ where: { tenantId: request.tenantId,
      branchId: request.branchId, sourceType: 'STOCK_TRANSFER',
      sourceDocumentId: transfer.id, sourceLineKey: request.sourceLineKey,
      status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] } } }),
    tx.stockAllocation.count({ where: { tenantId: request.tenantId,
      branchId: request.branchId, sourceType: 'STOCK_TRANSFER_LINE',
      sourceDocumentId: transfer.id, sourceLineKey: request.sourceLineKey,
      status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] } } })
  ])
  if (existingReservations || existingAllocations) throw new RpcFault('CONFLICT')
  return { transferLineId: line.id }
}

/** Translate a posted SHIPMENT event's line key to its approved transfer LINE key. */
export async function getIssuedTransferHoldLine(
  tx: Prisma.TransactionClient, movement: {
    tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
    sourceDocumentId: string; sourceEventId: string; sourceLineKey: string;
    productId: string; productVariantId: string; unitId: string;
    lotId: string | null; serialNumberId: string | null;
    quantityDeltaScaled: bigint; quantityScale: number
  }
): Promise<string> {
  const shipment = await tx.stockTransferShipment.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    branchId: movement.branchId, warehouseId: movement.warehouseId,
    stockTransferId: movement.sourceDocumentId, eventId: movement.sourceEventId,
    shipmentLineKey: movement.sourceLineKey, status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] }
  }, select: { stockTransferLineId: true, quantityScaled: true, quantityScale: true,
    lotId: true, serialNumberId: true } })
  if (!shipment || shipment.quantityScaled !== -movement.quantityDeltaScaled ||
    shipment.quantityScale !== movement.quantityScale ||
    shipment.lotId !== movement.lotId || shipment.serialNumberId !== movement.serialNumberId) {
    throw new RpcFault('CONFLICT')
  }
  const posted = await tx.stockMovement.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    branchId: movement.branchId, warehouseId: movement.warehouseId,
    sourceDocumentId: movement.sourceDocumentId,
    sourceEventId: movement.sourceEventId, sourceLineKey: movement.sourceLineKey,
    movementType: 'TRANSFER_ISSUE', quantityDeltaScaled: movement.quantityDeltaScaled
  }, select: { id: true } })
  if (!posted) throw new RpcFault('CONFLICT')
  const line = await tx.stockTransferLine.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    stockTransferId: movement.sourceDocumentId, id: shipment.stockTransferLineId
  }, select: { lineKey: true, productId: true, productVariantId: true, unitId: true } })
  if (!line || line.productId !== movement.productId ||
    line.productVariantId !== movement.productVariantId || line.unitId !== movement.unitId) {
    throw new RpcFault('CONFLICT')
  }
  return line.lineKey
}
