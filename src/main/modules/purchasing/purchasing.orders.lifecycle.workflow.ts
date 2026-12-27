// src/main/modules/purchasing/purchasing.orders.lifecycle.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchaseOrderTransitionRequest } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { calculateDraftPurchaseTotals } from './purchasing.policies'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse, resolvePurchaseOrderLines } from './purchasing.orders.eligibility'
import { fingerprintPurchaseOrderLines } from './purchasing.orders.audit'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { verifySubmittedPurchaseApproval, applyVerifiedPurchaseApproval,
  verifyAppliedPurchaseApproval, localPurchaseApproval, localOrderFingerprint } from './purchasing.orders.approval'
import { purchaseOrderRecord } from './purchasing.orders.data'

export async function transitionPurchaseOrder(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: PurchaseOrderTransitionRequest, canReadSensitive: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const order = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.orderId
  }, include: { lines: true } })
  if (!order) throw new RpcFault('INVALID_REQUEST')
  if (order.version !== request.version) throw new RpcFault('CONFLICT')
  if (order.receiptCount !== 0 || order.invoiceCount !== 0 ||
    order.lines.length !== order.expectedLineCount ||
    order.expectedLineCount < 1 || order.lines.length > 100 ||
    !order.requireApproval || order.allowOverReceiving || order.allowDirectInvoicing) {
    throw new RpcFault('CONFLICT')
  }
  await verifyPurchaseSupplier(tx, actor, order.supplierPartyId, canReadSensitive)
  await verifyPurchaseReceivingWarehouse(tx, actor, request.legalEntityId,
    request.branchId, order.receivingWarehouseId)
  for(const id of new Set(order.lines.flatMap(line=>line.warehouseId?[line.warehouseId]:[])))await verifyPurchaseReceivingWarehouse(tx,actor,request.legalEntityId,request.branchId,id)
  const fingerprint = fingerprintPurchaseOrderLines(order.lines)
  if (order.lines.some(line => line.discountMinor !== 0n || line.taxMinor !== 0n || line.taxIncluded)) throw new RpcFault('CONFLICT')
  const now = new Date()
  if (request.action === 'SUBMIT' || request.action === 'APPLY_APPROVAL' || request.action === 'CONFIRM_LOCAL') {
    const inputs = order.lines.map(line => {
      if (!isPurchaseCurrency(line.currencyCode)) throw new RpcFault('CONFLICT')
      return {
        lineKey: line.lineKey, productId: line.productId,
        productVariantId: line.productVariantId, unitId: line.unitId,
        currencyCode: line.currencyCode,
        orderedQuantityScaled: line.orderedQuantityScaled.toString(),
        quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
        conversionNumerator: line.conversionNumerator.toString(),
        conversionDenominator: line.conversionDenominator.toString(),
        unitPriceScaled: line.unitPriceScaled.toString(),
        unitPriceScale: line.unitPriceScale,
        ...(line.warehouseId?{warehouseId:line.warehouseId}:{}),
        ...(line.priceSelectionMode==='LIST'?{priceSelectionMode:'LIST' as const,priceListId:line.priceListIdSnapshot}:line.priceSelectionMode==='MANUAL'?{priceSelectionMode:'MANUAL' as const}:{})
      }
    })
    const resolved = await resolvePurchaseOrderLines(tx, actor, inputs, now,order.legalEntityId)
    for (const [index, line] of order.lines.entries()) {
      const current = resolved[index]
      if ((current.priceListId??null)!==line.priceListIdSnapshot||(current.priceListItemId??null)!==line.priceListItemIdSnapshot||current.baseQuantityScaled !== line.orderedBaseQuantityScaled ||
        current.subtotalMinor !== line.subtotalMinor ||
        current.subtotalMinor !== line.lineTotalMinor ||
        current.requiresLotTracking !== line.requiresLotTracking ||
        current.requiresSerialTracking !== line.requiresSerialTracking ||
        current.requiresExpiryDate !== line.requiresExpiryDate) {
        throw new RpcFault('CONFLICT')
      }
    }
    const expectedTotals = calculateDraftPurchaseTotals(resolved)
    const storedTotals = purchaseOrderRecord(order).currencyTotalsSnapshot
    if (storedTotals.length !== expectedTotals.length || expectedTotals.some(expected =>
      !storedTotals.some(stored => stored.currencyCode === expected.currencyCode &&
        stored.totalMinor === expected.totalMinor && stored.subtotalMinor === expected.subtotalMinor))) {
      throw new RpcFault('CONFLICT')
    }
  }
  const oldStatus = order.status
  let newStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'SENT' | 'CANCELLED'
  let approvalReference: string | null = null
  if (request.action === 'SUBMIT' || request.action === 'CONFIRM_LOCAL') {
    if (order.status !== 'DRAFT' || !order.receivingWarehouseId ||
      order.lines.some((line) => line.status !== 'DRAFT' ||
        line.receivedQuantityScaled !== 0n || line.receivedBaseQuantityScaled !== 0n ||
        line.approvedQuantityScaled !== null || line.approvedBaseQuantityScaled !== null ||
        line.cancelledQuantityScaled !== 0n || line.orderedQuantityScaled <= 0n || line.orderedBaseQuantityScaled <= 0n ||
        line.subtotalMinor === null || line.lineTotalMinor === null)) {
      throw new RpcFault('CONFLICT')
    }
    if (request.action === 'CONFIRM_LOCAL') {
      if (order.approvalReference || order.approvedAt || order.approvedById || order.requestedById || order.submittedAt) throw new RpcFault('CONFLICT')
      approvalReference = await localPurchaseApproval(tx, actor, order)
      newStatus = 'APPROVED'
    } else {
      await verifySubmittedPurchaseApproval(tx, actor, order, fingerprint)
      newStatus = 'PENDING_APPROVAL'
    }
  } else if (request.action === 'APPLY_APPROVAL') {
    if (order.status !== 'PENDING_APPROVAL' || !order.receivingWarehouseId ||
      order.lines.some((line) => line.status !== 'DRAFT' ||
        line.receivedQuantityScaled !== 0n || line.approvedQuantityScaled !== null)) {
      throw new RpcFault('CONFLICT')
    }
    approvalReference = await applyVerifiedPurchaseApproval(tx, actor, order, fingerprint)
    newStatus = 'APPROVED'
  } else if (request.action === 'MARK_SENT') {
    if (order.status !== 'APPROVED' || !order.approvalReference ||
      !order.approvedAt || !order.approvedById ||
      order.lines.some((line) => line.status !== 'APPROVED' ||
        line.approvedQuantityScaled === null)) throw new RpcFault('CONFLICT')
    await verifyAppliedPurchaseApproval(tx, actor, order)
    newStatus = 'SENT'
  } else if (request.action === 'CANCEL_DRAFT') {
    if (order.status !== 'DRAFT' ||
      order.lines.some((line) => line.status !== 'DRAFT' ||
        line.receivedQuantityScaled !== 0n || line.approvedQuantityScaled !== null)) {
      throw new RpcFault('CONFLICT')
    }
    newStatus = 'CANCELLED'
  } else {
    throw new RpcFault('INVALID_PAYLOAD')
  }
  const updated = await tx.purchaseOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: order.id, version: request.version,
    status: oldStatus, receiptCount: 0, invoiceCount: 0
  }, data: {
    status: newStatus, version: { increment: 1 }, updatedById: actor.userId,
    ...(newStatus === 'PENDING_APPROVAL' ? { requestedById: actor.userId, submittedAt: now } : {}),
    ...(newStatus === 'APPROVED' ? { approvedById: actor.userId,
      approvedAt: request.action === 'CONFIRM_LOCAL' ? now : new Date(), approvalReference } : {}),
    ...(request.action === 'CONFIRM_LOCAL' ? { requestedById: actor.userId, submittedAt: now } : {}),
    ...(newStatus === 'SENT' ? { sentAt: now } : {}),
    ...(newStatus === 'CANCELLED' ? { cancelledById: actor.userId,
      cancellationReasonCode: request.reasonCode, cancelledAt: now } : {})
  } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  if (newStatus === 'APPROVED') {
    const groups = new Map<string, typeof order.lines>()
    for (const line of order.lines) {
      const key = JSON.stringify([line.orderedQuantityScaled.toString(), line.orderedBaseQuantityScaled.toString(), line.version])
      const group = groups.get(key)
      if (group) group.push(line)
      else groups.set(key, [line])
    }
    for (const group of groups.values()) {
      const line = group[0]
      const lineUpdated = await tx.purchaseOrderLine.updateMany({ where: {
        tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
        branchId: request.branchId, purchaseOrderId: order.id,
        id: { in: group.map(item => item.id) }, version: line.version, status: 'DRAFT'
      }, data: { status: 'APPROVED', approvedQuantityScaled: line.orderedQuantityScaled,
        approvedBaseQuantityScaled: line.orderedBaseQuantityScaled, approvedAt: now,
        version: { increment: 1 }, updatedById: actor.userId } })
      if (lineUpdated.count !== group.length) throw new RpcFault('CONFLICT')
    }
    const updatedCount = await tx.purchaseOrder.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId, id: order.id, version: request.version + 1,
      status: 'APPROVED'
    }, data: { approvedLineCount: order.lines.length } })
    if (updatedCount.count !== 1) throw new RpcFault('CONFLICT')
  }
  if (newStatus === 'CANCELLED') {
    const groups = new Map<string, typeof order.lines>()
    for (const line of order.lines) {
      const key = JSON.stringify([line.orderedQuantityScaled.toString(), line.orderedBaseQuantityScaled.toString(), line.version])
      const group = groups.get(key)
      if (group) group.push(line)
      else groups.set(key, [line])
    }
    for (const group of groups.values()) {
      const line = group[0]
      const changed = await tx.purchaseOrderLine.updateMany({ where: {
        tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
        branchId: request.branchId, purchaseOrderId: order.id,
        id: { in: group.map(item => item.id) }, version: line.version, status: 'DRAFT'
      }, data: { status: 'CANCELLED', cancelledAt: now,
        cancelledQuantityScaled: line.orderedQuantityScaled,
        version: { increment: 1 }, updatedById: actor.userId } })
      if (changed.count !== group.length) throw new RpcFault('CONFLICT')
    }
    const updatedCount = await tx.purchaseOrder.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId, id: order.id, version: request.version + 1,
      status: 'CANCELLED'
    }, data: { cancelledLineCount: order.lines.length } })
    if (updatedCount.count !== 1) throw new RpcFault('CONFLICT')
  }
  const after = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: order.id
  }, include: { lines: true } })
  if (!after || after.status !== newStatus || after.version !== request.version + 1) {
    throw new RpcFault('CONFLICT')
  }
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    actionCode: `PURCHASE_ORDER_${request.action}`,
    resourceType: 'PURCHASE_ORDER',
    before: { id: order.id, version: order.version, status: oldStatus },
    after: { id: after.id, version: after.version, status: after.status },
    changedFields: request.action === 'CONFIRM_LOCAL'
      ? ['status', 'version', 'lines', 'approvalReference', 'approvedById', 'approvedAt']
      : ['status', 'version', 'lines'],
    lineFingerprint: request.action === 'CONFIRM_LOCAL' ? localOrderFingerprint(after) : fingerprint
  })
  return purchaseOrderRecord(after)
}
