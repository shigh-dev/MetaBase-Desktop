// src/main/modules/inventory/inventory.transfers.posting.ts
import { allocateWeightedAverageIssueCost, readVerifiedWeightedAverageStock, transferReceiptValue } from './inventory.weighted-average-cost.service'
import { rescaleStockQuantity } from './inventory.balances.projection'
import { nextOpeningTime } from './inventory.opening.valuation'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact, isInventoryPositiveInt64 } from '../../../shared/contracts/inventory-validation'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { InventoryTransferShipRequest, InventoryTransferReceiveRequest } from '../../../shared/contracts/inventory-transfers'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { assertInventoryPostingEligibility } from './inventory.movements.eligibility'
import { verifyInventoryMovementSource } from './inventory.movements.sources'
import { applyInventoryMovementProjection } from './inventory.balances.projection'
import { consumeTransferReservationInTransaction } from './inventory.reservations.actions'
import { consumeTransferAllocationInTransaction } from './inventory.allocations.actions'
import { appendInventoryTransferAudit } from './inventory.transfers.audit'
import { transferSelect, transferToRecord } from './inventory.transfers.data'
import { findActiveTransferWarehouses } from './inventory.transfers.workflow'

async function appendVerifiedTransferMovement(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  draft: StockMovementDraft
): Promise<void> {
  if (!isStockMovementDraft(draft) || draft.serialNumberId ||
    draft.sourceType !== 'STOCK_TRANSFER' ||
    !['TRANSFER_ISSUE', 'TRANSFER_RECEIPT'].includes(draft.movementType) ||
    actor.tenantId !== draft.tenantId) throw new RpcFault('INVALID_REQUEST')
  const exists = await tx.stockMovement.findFirst({ where: {
    tenantId: draft.tenantId, branchId: draft.branchId,
    sourceEventId: draft.sourceEventId, sourceLineKey: draft.sourceLineKey,
    movementIndex: draft.movementIndex
  }, select: { id: true } })
  if (exists) throw new RpcFault('CONFLICT')
  await verifyInventoryMovementSource(tx, draft)
  await assertInventoryPostingEligibility(tx, draft)
  // The simple base-unit inventory flow carries the exact functional-currency
  // value through transit. Tracked/bin/conversion flows retain their existing policy.
  let cost: { totalCostMinor: bigint; costCurrencyCode: string; valuationMethodSnapshot: 'WEIGHTED_AVERAGE' } | undefined
  let postedAt: Date | undefined
  if (!draft.storageLocationId && !draft.storageBinId && !draft.lotId &&
      draft.conversionNumerator === '1' && draft.conversionDenominator === '1') {
    const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: draft.legalEntityId } })
    if (settings?.inventoryValuationMethod === 'WEIGHTED_AVERAGE' && settings.moneyRoundingMode === 'HALF_UP') {
      const last = await tx.stockMovement.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: draft.legalEntityId,
        branchId: draft.branchId, warehouseId: draft.warehouseId, productId: draft.productId,
        productVariantId: draft.productVariantId }, orderBy: { postedAt: 'desc' }, select: { postedAt: true } })
      postedAt = await nextOpeningTime(last?.postedAt.getTime())
      const current = { ...draft, effectiveAt: postedAt.toISOString() }
      const currency = settings.functionalCurrencyCode
      let value: bigint
      if (draft.movementType === 'TRANSFER_ISSUE') {
        const stock = await readVerifiedWeightedAverageStock(tx, actor, current)
        value = allocateWeightedAverageIssueCost(stock.valueMinor, stock.quantityScaled,
          rescaleStockQuantity(-BigInt(draft.quantityDeltaScaled), draft.quantityScale, stock.quantityScale))
      } else value = await transferReceiptValue(tx, actor, current, currency)
      cost = { totalCostMinor: value, costCurrencyCode: currency, valuationMethodSnapshot: 'WEIGHTED_AVERAGE' }
    }
  }
  const created = await tx.stockMovement.create({ data: {
    ...cost, ...(postedAt ? { postedAt } : {}),
    tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
    branchId: draft.branchId, warehouseId: draft.warehouseId,
    storageLocationId: draft.storageLocationId ?? null,
    storageBinId: draft.storageBinId ?? null,
    productId: draft.productId, productVariantId: draft.productVariantId,
    unitId: draft.unitId, lotId: draft.lotId ?? null, serialNumberId: null,
    movementType: draft.movementType, sourceType: 'STOCK_TRANSFER',
    stockTransferId: draft.sourceDocumentId,
    sourceEventId: draft.sourceEventId,
    sourceDocumentId: draft.sourceDocumentId,
    sourceLineKey: draft.sourceLineKey, movementIndex: draft.movementIndex,
    sourceAggregateVersion: draft.sourceAggregateVersion ?? null,
    quantityDeltaScaled: BigInt(draft.quantityDeltaScaled),
    quantityScale: draft.quantityScale,
    baseQuantityDeltaScaled: BigInt(draft.baseQuantityDeltaScaled),
    baseQuantityScale: draft.baseQuantityScale,
    conversionNumerator: BigInt(draft.conversionNumerator),
    conversionDenominator: BigInt(draft.conversionDenominator),
    occurredAt: new Date(draft.occurredAt), effectiveAt: new Date(draft.effectiveAt),
    actorUserId: actor.userId, originDeviceId: actor.deviceId,
    originBranchId: draft.branchId
  } })
  if (draft.movementType === 'TRANSFER_ISSUE') {
    await consumeTransferReservationInTransaction(tx, actor, created)
    await consumeTransferAllocationInTransaction(tx, actor, created)
  }
  await applyInventoryMovementProjection(tx, draft, created)
  if (draft.movementType === 'TRANSFER_ISSUE') {
    const updated = await tx.stockTransferShipment.updateMany({ where: {
      tenantId: draft.tenantId, stockTransferId: draft.sourceDocumentId,
      eventId: draft.sourceEventId, shipmentLineKey: draft.sourceLineKey,
      sourceStockMovementId: null
    }, data: { sourceStockMovementId: created.id,
      sourceStockMovementEventId: created.eventId } })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
  } else {
    const updated = await tx.stockTransferReceipt.updateMany({ where: {
      tenantId: draft.tenantId, stockTransferId: draft.sourceDocumentId,
      eventId: draft.sourceEventId, receiptLineKey: draft.sourceLineKey,
      destinationStockMovementId: null
    }, data: { destinationStockMovementId: created.id,
      destinationStockMovementEventId: created.eventId } })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
  }
}

async function fetchTransfer(tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  transferId: string, expectedVersion: number) {
  const row = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
    id: transferId } })
  if (!row || row.version !== expectedVersion ||
    !['APPROVED', 'PARTIALLY_SHIPPED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(row.status) ||
    !row.approvedById || !row.approvedAt || !row.approvalReference) {
    throw new RpcFault('CONFLICT')
  }
  await findActiveTransferWarehouses(tx, actor.tenantId, row.legalEntityId,
    row.fromBranchId, row.fromWarehouseId,
    row.toBranchId, row.toWarehouseId)
  return row
}

export async function shipApprovedInventoryTransfer(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  input: InventoryTransferShipRequest
) {
  const transfer = await fetchTransfer(tx, actor, input.transferId, input.expectedVersion)
  const line = await tx.stockTransferLine.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    stockTransferId: transfer.id, id: input.transferLineId
  } })
  if (!line || !['APPROVED', 'ALLOCATED', 'PARTIALLY_SHIPPED', 'PARTIALLY_RECEIVED'].includes(line.status) ||
    line.requiresSerialTracking || !line.approvedQuantityScaled ||
    !line.approvedBaseQuantityScaled ||
    line.requiresLotTracking && !input.lotId ||
    line.sourceLotId !== (input.lotId ?? null)) throw new RpcFault('CONFLICT')
  const quantity = BigInt(input.quantityScaled)
  const baseQuantityText = convertInventoryQuantityExact({
    quantityScaled: input.quantityScaled, quantityScale: line.quantityScale,
    baseQuantityScale: line.baseQuantityScale,
    numerator: line.conversionNumerator.toString(),
    denominator: line.conversionDenominator.toString()
  })
  if (!baseQuantityText || !isInventoryPositiveInt64(baseQuantityText)) throw new RpcFault('INVALID_REQUEST')
  const baseQuantity = BigInt(baseQuantityText)
  if (quantity > line.approvedQuantityScaled - line.shippedQuantityScaled ||
    baseQuantity > line.approvedBaseQuantityScaled - line.shippedBaseQuantityScaled ||
    !transfer.allowPartialShipment &&
      quantity !== line.approvedQuantityScaled - line.shippedQuantityScaled) {
    throw new RpcFault('CONFLICT')
  }
  const updatedLineStatus = quantity === line.approvedQuantityScaled - line.shippedQuantityScaled
      ? (line.receivedQuantityScaled > 0n ? 'PARTIALLY_RECEIVED' : 'SHIPPED')
      : 'PARTIALLY_SHIPPED'
  const lineBump = await tx.stockTransferLine.updateMany({ where: {
    tenantId: actor.tenantId, id: line.id, version: line.version,
    status: line.status, shippedQuantityScaled: line.shippedQuantityScaled
  }, data: { shippedQuantityScaled: { increment: quantity },
    shippedBaseQuantityScaled: { increment: baseQuantity },
    status: updatedLineStatus, firstShippedAt: line.firstShippedAt ?? new Date(),
    lastShippedAt: new Date(), version: { increment: 1 } } })
  if (lineBump.count !== 1) throw new RpcFault('CONFLICT')
  const shipment = await tx.stockTransferShipment.create({ data: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, warehouseId: transfer.fromWarehouseId,
    stockTransferId: transfer.id, stockTransferLineId: line.id,
    shipmentGroupKey: `TX-${transfer.id}`, shipmentLineKey: input.shipmentLineKey,
    status: 'POSTED', quantityScaled: quantity, quantityScale: line.quantityScale,
    baseQuantityScaled: baseQuantity, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator,
    lotId: input.lotId ?? null, serialNumberId: null,
    postedAt: new Date(), shippedAt: new Date(),
    shippedById: actor.userId, createdById: actor.userId,
    originDeviceId: actor.deviceId
  }, select: { id: true, eventId: true, status: true, version: true } })
  const shipmentLines = await tx.stockTransferLine.findMany({ where: {
    tenantId: actor.tenantId, stockTransferId: transfer.id },
    select: { approvedQuantityScaled: true, shippedQuantityScaled: true }, take: 501 })
  if (shipmentLines.length !== transfer.approvedLineCount) throw new RpcFault('CONFLICT')
  const shippedLineCount = shipmentLines.filter(row => row.approvedQuantityScaled !== null &&
    row.shippedQuantityScaled === row.approvedQuantityScaled).length
  const nextStatus = shippedLineCount === transfer.approvedLineCount ? 'IN_TRANSIT' : 'PARTIALLY_SHIPPED'
  const headerNextStatus = transfer.status === 'PARTIALLY_RECEIVED' ? 'PARTIALLY_RECEIVED' : nextStatus
  const bump = await tx.stockTransfer.updateMany({ where: {
    tenantId: actor.tenantId, id: transfer.id, version: transfer.version,
    status: transfer.status
  }, data: { status: headerNextStatus,
    shippedLineCount, shipmentCount: { increment: 1 },
    firstShippedAt: transfer.firstShippedAt ?? new Date(), lastShippedAt: new Date(),
    version: { increment: 1 } } })
  if (bump.count !== 1) throw new RpcFault('CONFLICT')
  const now = new Date().toISOString()
  await appendVerifiedTransferMovement(tx, actor, {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, warehouseId: transfer.fromWarehouseId,
    storageLocationId: input.storageLocationId ?? null,
    storageBinId: input.storageBinId ?? null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: input.lotId ?? null,
    movementType: 'TRANSFER_ISSUE', sourceType: 'STOCK_TRANSFER',
    sourceEventId: shipment.eventId, sourceDocumentId: transfer.id,
    sourceLineKey: input.shipmentLineKey, movementIndex: 0,
    sourceAggregateVersion: transfer.version + 1,
    quantityDeltaScaled: (-quantity).toString(), quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: (-baseQuantity).toString(),
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    occurredAt: now, effectiveAt: now
  })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, actionCode: 'TRANSFER_LINE_SHIP',
    resourceType: 'STOCK_TRANSFER_LINE', before: line,
    after: { id: line.id, status: updatedLineStatus, version: line.version + 1 },
    fields: ['status', 'shippedQuantityScaled'] })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, actionCode: 'TRANSFER_SHIPMENT_POST',
    resourceType: 'STOCK_TRANSFER_SHIPMENT', before: null,
    after: shipment, fields: ['status', 'quantityScaled', 'sourceStockMovementId'] })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, actionCode: 'TRANSFER_SHIP',
    resourceType: 'STOCK_TRANSFER', before: transfer,
    after: { id: transfer.id, status: headerNextStatus, version: transfer.version + 1 },
    fields: ['status', 'shippedLineCount', 'shipmentCount'] })
  const after = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
    id: transfer.id }, select: transferSelect })
  if (!after) throw new RpcFault('CONFLICT')
  return transferToRecord(after)
}

export async function receivePostedInventoryTransfer(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  input: InventoryTransferReceiveRequest
) {
  const transfer = await fetchTransfer(tx, actor, input.transferId, input.expectedVersion)
  const shipment = await tx.stockTransferShipment.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    stockTransferId: transfer.id, id: input.shipmentId,
    status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] }
  } })
  if (!shipment || shipment.serialNumberId) throw new RpcFault('INVALID_REQUEST')
  const [line, issue, postedReceipts] = await Promise.all([
    tx.stockTransferLine.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: transfer.legalEntityId, stockTransferId: transfer.id,
      id: shipment.stockTransferLineId } }),
    tx.stockMovement.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
      branchId: transfer.fromBranchId, warehouseId: transfer.fromWarehouseId,
      sourceType: 'STOCK_TRANSFER', movementType: 'TRANSFER_ISSUE',
      sourceEventId: shipment.eventId, sourceDocumentId: transfer.id
    }, select: { id: true } }),
    tx.stockTransferReceipt.findMany({ where: { tenantId: actor.tenantId,
      sourceShipmentId: shipment.id, status: 'POSTED' },
      select: { acceptedQuantityScaled: true }, take: 1001 })
  ])
  if (!line || !issue || postedReceipts.length > 1000 ||
    !['PARTIALLY_SHIPPED', 'SHIPPED', 'PARTIALLY_RECEIVED'].includes(line.status)) throw new RpcFault('CONFLICT')
  const destinationScope = { tenantId: actor.tenantId,
    legalEntityId: transfer.legalEntityId, branchId: transfer.toBranchId,
    warehouseId: transfer.toWarehouseId }
  const [destinationWarehouse, destinationLocation, destinationBin, lot] = await Promise.all([
    tx.warehouse.findFirst({ where: { tenantId: destinationScope.tenantId, legalEntityId: destinationScope.legalEntityId,
        branchId: destinationScope.branchId, id: transfer.toWarehouseId },
      select: { isQuarantineWarehouse: true } }),
    input.storageLocationId ? tx.storageLocation.findFirst({ where: {
      ...destinationScope, id: input.storageLocationId },
      select: { requiresQualityInspection: true, isQuarantineLocation: true } }) : Promise.resolve(null),
    input.storageBinId ? tx.storageBin.findFirst({ where: {
      ...destinationScope, id: input.storageBinId,
      storageLocationId: input.storageLocationId ?? undefined },
      select: { requiresQualityInspection: true, isQuarantineBin: true } }) : Promise.resolve(null),
    shipment.lotId ? tx.stockLot.findFirst({ where: {
      tenantId: actor.tenantId, id: shipment.lotId, productId: line.productId,
      productVariantId: line.productVariantId, warehouseId: null },
      select: { status: true, qualityStatus: true, isRecallAffected: true,
        expiresOn: true, requiresQualityInspection: true } }) : Promise.resolve(null)
  ])
  if (!destinationWarehouse || destinationWarehouse.isQuarantineWarehouse ||
    input.storageLocationId && (!destinationLocation ||
      destinationLocation.requiresQualityInspection || destinationLocation.isQuarantineLocation) ||
    input.storageBinId && (!destinationBin ||
      destinationBin.requiresQualityInspection || destinationBin.isQuarantineBin) ||
    shipment.lotId && (!lot || lot.status !== 'ACTIVE' ||
      lot.qualityStatus !== 'RELEASED' || lot.isRecallAffected ||
      lot.requiresQualityInspection ||
      lot.expiresOn !== null && lot.expiresOn <= new Date())) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const alreadyReceived = postedReceipts.reduce((sum, x) => sum + x.acceptedQuantityScaled, 0n)
  const qty = BigInt(input.acceptedQuantityScaled)
  if (qty > shipment.quantityScaled - alreadyReceived ||
    qty > line.shippedQuantityScaled - line.receivedQuantityScaled ||
    !transfer.allowPartialReceipt && qty !== shipment.quantityScaled - alreadyReceived) {
    throw new RpcFault('CONFLICT')
  }
  const baseText = convertInventoryQuantityExact({
    quantityScaled: input.acceptedQuantityScaled, quantityScale: shipment.quantityScale,
    baseQuantityScale: shipment.baseQuantityScale,
    numerator: shipment.conversionNumerator.toString(),
    denominator: shipment.conversionDenominator.toString()
  })
  if (!baseText || !isInventoryPositiveInt64(baseText)) throw new RpcFault('CONFLICT')
  const baseQty = BigInt(baseText)
  if (baseQty > line.shippedBaseQuantityScaled - line.receivedBaseQuantityScaled) throw new RpcFault('CONFLICT')
  const lineNext = line.receivedQuantityScaled + qty === line.approvedQuantityScaled
    ? 'RECEIVED' : 'PARTIALLY_RECEIVED'
  const updated = await tx.stockTransferLine.updateMany({ where: {
    tenantId: actor.tenantId, id: line.id, status: line.status, version: line.version,
    receivedQuantityScaled: line.receivedQuantityScaled
  }, data: { receivedQuantityScaled: { increment: qty },
    receivedBaseQuantityScaled: { increment: baseQty }, status: lineNext,
    firstReceivedAt: line.firstReceivedAt ?? new Date(),
    lastReceivedAt: new Date(), version: { increment: 1 } } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  const receipt = await tx.stockTransferReceipt.create({ data: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    branchId: transfer.toBranchId, warehouseId: transfer.toWarehouseId,
    stockTransferId: transfer.id, stockTransferLineId: line.id,
    sourceShipmentId: shipment.id, sourceShipmentEventId: shipment.eventId,
    receiptGroupKey: `TX-${transfer.id}`, receiptLineKey: input.receiptLineKey,
    status: 'POSTED', condition: 'GOOD', quantityScale: shipment.quantityScale,
    baseQuantityScale: shipment.baseQuantityScale,
    expectedQuantityScaled: qty, physicallyReceivedQuantityScaled: qty,
    acceptedQuantityScaled: qty, acceptedBaseQuantityScaled: baseQty,
    conversionNumerator: shipment.conversionNumerator,
    conversionDenominator: shipment.conversionDenominator,
    lotId: shipment.lotId, serialNumberId: null,
    qualityInspectionRequired: false, qualityInspectionPassed: null,
    physicallyReceivedAt: new Date(), postedAt: new Date(),
    receivedById: actor.userId, postedById: actor.userId,
    createdById: actor.userId, originDeviceId: actor.deviceId
  }, select: { id: true, eventId: true, status: true, version: true } })
  const receivedLineCount = await tx.stockTransferLine.count({ where: {
    tenantId: actor.tenantId, stockTransferId: transfer.id, status: 'RECEIVED'
  } })
  const nextStatus = receivedLineCount === transfer.approvedLineCount
    ? 'RECEIVED' : 'PARTIALLY_RECEIVED'
  const transferBump = await tx.stockTransfer.updateMany({ where: {
    tenantId: actor.tenantId, id: transfer.id, version: transfer.version,
    status: transfer.status
  }, data: { status: nextStatus, receivedLineCount,
    receiptCount: { increment: 1 },
    firstReceivedAt: transfer.firstReceivedAt ?? new Date(),
    lastReceivedAt: new Date(), version: { increment: 1 } } })
  if (transferBump.count !== 1) throw new RpcFault('CONFLICT')
  const now = new Date().toISOString()
  await appendVerifiedTransferMovement(tx, actor, {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    branchId: transfer.toBranchId, warehouseId: transfer.toWarehouseId,
    storageLocationId: input.storageLocationId ?? null,
    storageBinId: input.storageBinId ?? null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: shipment.lotId,
    movementType: 'TRANSFER_RECEIPT', sourceType: 'STOCK_TRANSFER',
    sourceEventId: receipt.eventId, sourceDocumentId: transfer.id,
    sourceLineKey: input.receiptLineKey, movementIndex: 0,
    sourceAggregateVersion: transfer.version + 1,
    quantityDeltaScaled: qty.toString(), quantityScale: shipment.quantityScale,
    baseQuantityDeltaScaled: baseQty.toString(),
    baseQuantityScale: shipment.baseQuantityScale,
    conversionNumerator: shipment.conversionNumerator.toString(),
    conversionDenominator: shipment.conversionDenominator.toString(),
    occurredAt: now, effectiveAt: now
  })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.toBranchId, actionCode: 'TRANSFER_LINE_RECEIVE',
    resourceType: 'STOCK_TRANSFER_LINE', before: line,
    after: { id: line.id, status: lineNext, version: line.version + 1 },
    fields: ['status', 'receivedQuantityScaled'] })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.toBranchId, actionCode: 'TRANSFER_RECEIPT_POST',
    resourceType: 'STOCK_TRANSFER_RECEIPT', before: null,
    after: receipt, fields: ['status', 'acceptedQuantityScaled', 'destinationStockMovementId'] })
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.toBranchId, actionCode: 'TRANSFER_RECEIVE',
    resourceType: 'STOCK_TRANSFER', before: transfer,
    after: { id: transfer.id, status: nextStatus, version: transfer.version + 1 },
    fields: ['status', 'receivedLineCount', 'receiptCount'] })
  const after = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
    id: transfer.id }, select: transferSelect })
  if (!after) throw new RpcFault('CONFLICT')
  return transferToRecord(after)
}
