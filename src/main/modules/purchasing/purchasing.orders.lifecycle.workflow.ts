// src\main\modules\purchasing\purchasing.orders.lifecycle.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchaseOrderTransitionRequest } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse, resolvePurchaseOrderLine } from './purchasing.orders.eligibility'
import { fingerprintPurchaseOrderLines } from './purchasing.orders.audit'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { verifySubmittedPurchaseApproval, applyVerifiedPurchaseApproval,
  verifyAppliedPurchaseApproval } from './purchasing.orders.approval'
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
  const fingerprint = fingerprintPurchaseOrderLines(order.lines)
  const now = new Date()
  if (request.action === 'SUBMIT' || request.action === 'APPLY_APPROVAL') {
    for (const line of order.lines) {
      if (!isPurchaseCurrency(line.currencyCode)) throw new RpcFault('CONFLICT')
      const current = await resolvePurchaseOrderLine(tx, actor, {
        lineKey: line.lineKey, productId: line.productId,
        productVariantId: line.productVariantId, unitId: line.unitId,
        currencyCode: line.currencyCode,
        orderedQuantityScaled: line.orderedQuantityScaled.toString(),
        quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
        conversionNumerator: line.conversionNumerator.toString(),
        conversionDenominator: line.conversionDenominator.toString(),
        unitPriceScaled: line.unitPriceScaled.toString(),
        unitPriceScale: line.unitPriceScale
      }, now)
      if (current.baseQuantityScaled !== line.orderedBaseQuantityScaled ||
        current.subtotalMinor !== line.subtotalMinor ||
        current.subtotalMinor !== line.lineTotalMinor ||
        current.requiresLotTracking !== line.requiresLotTracking ||
        current.requiresSerialTracking !== line.requiresSerialTracking ||
        current.requiresExpiryDate !== line.requiresExpiryDate) {
        throw new RpcFault('CONFLICT')
      }
    }
  }
  const oldStatus = order.status
  let newStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'SENT' | 'CANCELLED'
  let approvalReference: string | null = null
  if (request.action === 'SUBMIT') {
    if (order.status !== 'DRAFT' || !order.receivingWarehouseId ||
      order.lines.some((line) => line.status !== 'DRAFT' ||
        line.receivedQuantityScaled !== 0n || line.approvedQuantityScaled !== null ||
        line.orderedQuantityScaled <= 0n || line.orderedBaseQuantityScaled <= 0n ||
        line.subtotalMinor === null || line.lineTotalMinor === null)) {
      throw new RpcFault('CONFLICT')
    }
    await verifySubmittedPurchaseApproval(tx, actor, order, fingerprint)
    newStatus = 'PENDING_APPROVAL'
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
      approvedAt: new Date(), approvalReference } : {}),
    ...(newStatus === 'SENT' ? { sentAt: now } : {}),
    ...(newStatus === 'CANCELLED' ? { cancelledById: actor.userId,
      cancellationReasonCode: request.reasonCode, cancelledAt: now } : {})
  } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  if (newStatus === 'APPROVED') {
    for (const line of order.lines) {
      const lineUpdated = await tx.purchaseOrderLine.updateMany({ where: {
        tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
        branchId: request.branchId, purchaseOrderId: order.id,
        id: line.id, version: line.version, status: 'DRAFT'
      }, data: { status: 'APPROVED', approvedQuantityScaled: line.orderedQuantityScaled,
        approvedBaseQuantityScaled: line.orderedBaseQuantityScaled, approvedAt: now,
        version: { increment: 1 }, updatedById: actor.userId } })
      if (lineUpdated.count !== 1) throw new RpcFault('CONFLICT')
    }
    await tx.purchaseOrder.updateMany({ where: {
      tenantId: actor.tenantId, id: order.id, version: request.version + 1,
      status: 'APPROVED'
    }, data: { approvedLineCount: order.lines.length } })
  }
  if (newStatus === 'CANCELLED') {
    for (const line of order.lines) {
      const changed = await tx.purchaseOrderLine.updateMany({ where: {
        tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
        branchId: request.branchId, purchaseOrderId: order.id,
        id: line.id, version: line.version, status: 'DRAFT'
      }, data: { status: 'CANCELLED', cancelledAt: now,
        cancelledQuantityScaled: line.orderedQuantityScaled,
        version: { increment: 1 }, updatedById: actor.userId } })
      if (changed.count !== 1) throw new RpcFault('CONFLICT')
    }
    await tx.purchaseOrder.updateMany({ where: {
      tenantId: actor.tenantId, id: order.id, version: request.version + 1,
      status: 'CANCELLED'
    }, data: { cancelledLineCount: order.lines.length } })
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
    changedFields: ['status', 'version', 'lines'], lineFingerprint: fingerprint
  })
  return purchaseOrderRecord(after)
}
