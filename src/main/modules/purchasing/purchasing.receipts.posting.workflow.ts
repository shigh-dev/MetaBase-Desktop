// src/main/modules/purchasing/purchasing.receipts.posting.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PostGoodsReceiptRequest, PostedGoodsReceiptResult } from '../../../shared/contracts/goods-receipt-posting'
import { convertInventoryQuantityExact } from '../../../shared/contracts/purchasing-validation'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { loadVerifiedReceiptPostingOrder } from './purchasing.receipts.inspection.eligibility'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { fingerprintInspectedReceipt, applyVerifiedGoodsReceiptApproval } from './purchasing.receipts.posting.approval'
import { postPurchaseReceiptLedgerLines } from './purchasing.receipts.posting.ledger'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

export async function postGoodsReceipt(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: PostGoodsReceiptRequest, sensitiveRead: boolean, local = false
): Promise<PostedGoodsReceiptResult> {
  const receipt = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.receiptId
  }, include: { lines: true } })
  if (!receipt || !receipt.purchaseOrderId ||
    receipt.source !== 'PURCHASE_ORDER') throw new RpcFault('INVALID_REQUEST')
  if (!receipt.supplierPartyId) throw new RpcFault('INVALID_REQUEST')
  if (receipt.status === 'POSTED') {
    await verifyPurchaseOrderScope(tx, actor, receipt.legalEntityId, receipt.branchId)
    await verifyPurchaseSupplier(tx, actor, receipt.supplierPartyId, sensitiveRead)
  }
  const order = receipt.status === 'POSTED' ? null :
    await loadVerifiedReceiptPostingOrder(tx, actor, receipt, sensitiveRead)
  const existing = await tx.stockMovement.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, goodsReceiptId: receipt.id
  }, select: { id: true, movementType: true, sourceType: true,
    sourceEventId: true, sourceDocumentId: true, movementIndex: true,
    sourceLineKey: true, quantityDeltaScaled: true, baseQuantityDeltaScaled: true,
    warehouseId: true, productId: true, productVariantId: true, unitId: true,
    storageLocationId: true, storageBinId: true, quantityScale: true, baseQuantityScale: true,
    conversionNumerator: true, conversionDenominator: true, sourceAggregateVersion: true },
  orderBy: { sourceLineKey: 'asc' }, take: 101 })
  const movementByKey = new Map(existing.map(row => [row.sourceLineKey, row]))
  if (receipt.status === 'POSTED' && receipt.version === request.version + 1 &&
    receipt.sourceEventId === receipt.id && Boolean(receipt.approvalReference) &&
    Boolean(receipt.approvedAt) && Boolean(receipt.postedById) &&
    Boolean(receipt.postedAt) && receipt.postedLineCount === receipt.lines.length &&
    receipt.lines.length > 0 && receipt.lines.length <= 100 && movementByKey.size === existing.length &&
    new Set(receipt.lines.map(line => line.lineKey)).size === receipt.lines.length && existing.length === receipt.lines.length &&
    receipt.lines.every((line) => {
      const movement = movementByKey.get(line.lineKey)
      return line.status === 'POSTED' && movement?.movementType === 'PURCHASE_RECEIPT' &&
        movement.sourceType === 'GOODS_RECEIPT' && movement.sourceEventId === receipt.id &&
        movement.sourceDocumentId === receipt.id && movement.movementIndex === 0 &&
        movement.sourceAggregateVersion === receipt.version && movement.warehouseId === receipt.warehouseId &&
        movement.productId === line.productId && movement.productVariantId === line.productVariantId &&
        movement.unitId === line.unitId && movement.storageLocationId === line.storageLocationId &&
        movement.storageBinId === line.storageBinId && movement.quantityScale === line.quantityScale &&
        movement.baseQuantityScale === line.baseQuantityScale && movement.conversionNumerator === line.conversionNumerator &&
        movement.conversionDenominator === line.conversionDenominator &&
        movement.quantityDeltaScaled === line.acceptedQuantityScaled &&
        movement.baseQuantityDeltaScaled === line.acceptedBaseQuantityScaled
    })) {
    return { receiptId: receipt.id, purchaseOrderId: receipt.purchaseOrderId,
      status: 'POSTED', version: receipt.version, sourceEventId: receipt.id,
      postedLineCount: existing.length, stockMovementIds: existing.map((row) => row.id) }
  }
  if (receipt.status !== 'PENDING_APPROVAL' || receipt.version !== request.version ||
    receipt.lines.length < 1 || receipt.lines.length > 100 || existing.length !== 0 ||
    receipt.expectedLineCount !== receipt.lines.length ||
    receipt.countedLineCount !== receipt.lines.length ||
    receipt.acceptedLineCount !== receipt.lines.length ||
    receipt.rejectedLineCount !== 0 || receipt.postedLineCount !== 0 ||
    !receipt.requiresInspection || !receipt.requiresApproval ||
    !receipt.inspectionReference || !receipt.inspectedAt ||
    !receipt.inspectedById || !receipt.receivedById ||
    (local ? receipt.inspectedById !== actor.userId || receipt.receivedById !== actor.userId ||
      receipt.createdById !== actor.userId : receipt.inspectedById === receipt.receivedById) || receipt.postedAt !== null) {
    throw new RpcFault('CONFLICT')
  }
  if (!order || order.expectedLineCount !== order.lines.length ||
    order.approvedLineCount !== order.expectedLineCount ||
    new Set(receipt.lines.map(line => line.purchaseOrderLineId)).size !== receipt.lines.length)
    throw new RpcFault('INVALID_REQUEST')
  const orderLines = new Map(order.lines.map((line) => [line.id, line]))
  for (const line of receipt.lines) {
    const source = line.purchaseOrderLineId ? orderLines.get(line.purchaseOrderLineId) : null
    if (!source || (source.warehouseId??order.receivingWarehouseId)!==receipt.warehouseId || source.purchaseOrderId !== order.id ||
      source.status === 'DRAFT' || source.status === 'CANCELLED' || source.status === 'CLOSED' ||
      !source.approvedAt || !source.approvedQuantityScaled ||
      !source.approvedBaseQuantityScaled || source.allowOverReceiving ||
      source.productId !== line.productId ||
      source.productVariantId !== line.productVariantId || source.unitId !== line.unitId ||
      source.currencyCode !== line.currencyCode ||
      source.quantityScale !== line.quantityScale ||
      source.baseQuantityScale !== line.baseQuantityScale ||
      source.conversionNumerator !== line.conversionNumerator ||
      source.conversionDenominator !== line.conversionDenominator ||
      source.receivedQuantityScaled < 0n || source.acceptedQuantityScaled < 0n ||
      source.receivedQuantityScaled + line.acceptedQuantityScaled > source.approvedQuantityScaled ||
      source.receivedBaseQuantityScaled + line.acceptedBaseQuantityScaled > source.approvedBaseQuantityScaled ||
      line.status !== 'ACCEPTED' || line.condition !== 'GOOD' ||
      line.acceptedQuantityScaled <= 0n || line.acceptedBaseQuantityScaled <= 0n ||
      line.acceptedQuantityScaled !== line.physicallyReceivedQuantityScaled ||
      line.acceptedBaseQuantityScaled !== line.physicallyReceivedBaseQuantityScaled ||
      line.rejectedQuantityScaled !== 0n || line.damagedQuantityScaled !== 0n ||
      line.quarantinedQuantityScaled !== 0n || line.rejectedBaseQuantityScaled !== 0n ||
      line.damagedBaseQuantityScaled !== 0n || line.quarantinedBaseQuantityScaled !== 0n ||
      line.requiresLotTracking || line.requiresSerialTracking || source.requiresExpiryDate ||
      line.qualityInspectionPassed !== true || !line.qualityInspectionReference ||
      line.inspectedById !== receipt.inspectedById || !line.inspectedAt ||
      line.postedAt !== null || !line.purchaseOrderId || line.purchaseOrderId !== order.id) {
      throw new RpcFault('INVALID_REQUEST')
    }
    const converted = convertInventoryQuantityExact({
      quantityScaled: line.acceptedQuantityScaled.toString(), quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    })
    if (converted !== line.acceptedBaseQuantityScaled.toString()) {
      throw new RpcFault('INVALID_REQUEST')
    }
  }
  const fingerprint = fingerprintInspectedReceipt(receipt.lines)
  if (local && await tx.approvalRequest.findFirst({ where: {
    tenantId: actor.tenantId, resourceType: 'GOODS_RECEIPT', resourceId: receipt.id
  }, select: { id: true } })) throw new RpcFault('ACCESS_DENIED')
  const approval = local ? `LOCAL_OWNER_RECEIPT:${fingerprint}` :
    await applyVerifiedGoodsReceiptApproval(tx, actor, receipt, fingerprint)
  const now = new Date()
  const ids = await postPurchaseReceiptLedgerLines(tx, actor, receipt, receipt.lines, now)
  const groups = new Map<number, string[]>()
  for (const line of receipt.lines) {
    const group = groups.get(line.version) ?? []
    group.push(line.id)
    groups.set(line.version, group)
  }
  for (const [version, lineIds] of groups) {
    const changed = await tx.goodsReceiptLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
      branchId: receipt.branchId, warehouseId: receipt.warehouseId,
      goodsReceiptId: receipt.id, id: { in: lineIds }, version,
      status: 'ACCEPTED'
    }, data: { status: 'POSTED', approvedById: actor.userId,
      approvedAt: now, postedById: actor.userId, postedAt: now,
      updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== lineIds.length) throw new RpcFault('CONFLICT')
  }
  for (const line of receipt.lines) {
    const source = orderLines.get(line.purchaseOrderLineId ?? '')
    if (!source || !source.approvedQuantityScaled || !source.approvedBaseQuantityScaled) {
      throw new RpcFault('CONFLICT')
    }
    const received = source.receivedQuantityScaled + line.acceptedQuantityScaled
    const baseReceived = source.receivedBaseQuantityScaled + line.acceptedBaseQuantityScaled
    const complete = received === source.approvedQuantityScaled &&
      baseReceived === source.approvedBaseQuantityScaled
    const updated = await tx.purchaseOrderLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      branchId: order.branchId, purchaseOrderId: order.id, id: source.id,
      version: source.version, status: source.status
    }, data: { receivedQuantityScaled: received, acceptedQuantityScaled: received,
      receivedBaseQuantityScaled: baseReceived, acceptedBaseQuantityScaled: baseReceived,
      status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
      firstReceivedAt: source.firstReceivedAt ?? now, lastReceivedAt: now,
      updatedById: actor.userId, version: { increment: 1 } } })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
  }
  const latestLines = await tx.purchaseOrderLine.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, purchaseOrderId: order.id
  }, select: { status: true, receivedQuantityScaled: true,
    approvedQuantityScaled: true, receivedBaseQuantityScaled: true,
    approvedBaseQuantityScaled: true }, take: 101 })
  if (latestLines.length !== order.expectedLineCount || latestLines.some((line) =>
    line.approvedQuantityScaled == null || line.approvedBaseQuantityScaled == null ||
    line.receivedQuantityScaled > line.approvedQuantityScaled ||
    line.receivedBaseQuantityScaled > line.approvedBaseQuantityScaled)) throw new RpcFault('CONFLICT')
  const complete = latestLines.every((line) => line.status === 'RECEIVED')
  const updatedOrder = await tx.purchaseOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, id: order.id, version: order.version,
    status: order.status
  }, data: {
    status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
    receivedLineCount: latestLines.filter((line) => line.status === 'RECEIVED').length,
    receiptCount: { increment: 1 }, firstReceivedAt: order.firstReceivedAt ?? now,
    lastReceivedAt: now, updatedById: actor.userId,
    version: { increment: 1 }
  } })
  if (updatedOrder.count !== 1) throw new RpcFault('CONFLICT')
  const updatedReceipt = await tx.goodsReceipt.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, id: receipt.id, version: request.version,
    status: 'PENDING_APPROVAL'
  }, data: { status: 'POSTED', sourceEventId: receipt.id,
    approvalReference: approval, approvedById: actor.userId, approvedAt: now,
    postedById: actor.userId, postedAt: now, firstPostedAt: now,
    postedLineCount: receipt.lines.length, updatedById: actor.userId,
    version: { increment: 1 } } })
  if (updatedReceipt.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: receipt.legalEntityId, branchId: receipt.branchId,
    actionCode: local ? 'GOODS_RECEIPT_POST_LOCAL' : 'GOODS_RECEIPT_POST', resourceType: 'GOODS_RECEIPT',
    before: { id: receipt.id, status: receipt.status, version: receipt.version },
    after: { id: receipt.id, status: 'POSTED', version: receipt.version + 1 },
    changedFields: ['status', 'version', 'postedLineCount', 'sourceEventId', 'lines'],
    lineFingerprint: fingerprint
  })
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: order.legalEntityId, branchId: order.branchId,
    actionCode: 'PURCHASE_ORDER_RECEIVE', resourceType: 'PURCHASE_ORDER',
    before: { id: order.id, status: order.status, version: order.version },
    after: { id: order.id, status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
      version: order.version + 1 },
    changedFields: ['status', 'version', 'receiptCount', 'lines']
  })
  return { receiptId: receipt.id, purchaseOrderId: order.id, status: 'POSTED',
    version: request.version + 1, sourceEventId: receipt.id,
    postedLineCount: ids.length, stockMovementIds: ids }
}
