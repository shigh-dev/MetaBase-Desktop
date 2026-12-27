// src/main/modules/purchasing/purchasing.receipts.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from '../../../shared/contracts/purchasing-validation'
import type { CreateGoodsReceiptDraftRequest } from '../../../shared/contracts/goods-receipt-drafts'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse } from './purchasing.orders.eligibility'
import { verifyAppliedPurchaseApproval } from './purchasing.orders.approval'

export interface ApprovedReceiptLine {
  readonly source: Prisma.PurchaseOrderLineGetPayload<{}>
  readonly lineKey: string
  readonly quantityScaled: bigint
  readonly baseQuantityScaled: bigint
}

export async function eligibleReceiptDraftLines(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreateGoodsReceiptDraftRequest, canReadSensitive: boolean
): Promise<{
  order: Prisma.PurchaseOrderGetPayload<{ include: { lines: true } }>
  lines: readonly ApprovedReceiptLine[]
}> {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const order = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.purchaseOrderId
  }, include: { lines: true } })
  if (!order || !['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status) ||
    order.receiptCount < 0 || order.expectedLineCount !== order.lines.length ||
    order.approvedLineCount !== order.expectedLineCount ||
    !order.requireApproval || order.allowOverReceiving || order.allowDirectInvoicing ||
    order.lines.some((line) => line.status !== 'APPROVED' &&
      line.status !== 'PARTIALLY_RECEIVED' && line.status !== 'RECEIVED')) {
    throw new RpcFault('INVALID_REQUEST')
  }
  await verifyPurchaseSupplier(tx, actor, order.supplierPartyId, canReadSensitive)
  await verifyPurchaseReceivingWarehouse(tx, actor, request.legalEntityId,
    request.branchId, request.warehouseId)
  await verifyAppliedPurchaseApproval(tx, actor, order)
  if (!order.allowPartialDelivery && request.lines.length !== order.lines.filter(line=>(line.warehouseId??order.receivingWarehouseId)===request.warehouseId).length) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (request.confirmGoodAndPost) {
    const warehouse = await tx.warehouse.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, id: request.warehouseId,
      status: 'ACTIVE', archivedAt: null, allowReceiving: true,
      allowPurchaseReceiving: true, isVirtualWarehouse: false,
      isQuarantineWarehouse: false, requireLocationTracking: false,
      requireBinTracking: false
    }, select: { id: true } })
    if (!warehouse) throw new RpcFault('INVALID_REQUEST')
  }
  const registered = new Map(order.lines.map((line) => [line.id, line]))
  const requestedIds = request.lines.map(line => line.purchaseOrderLineId)
  if (new Set(requestedIds).size !== requestedIds.length) throw new RpcFault('INVALID_REQUEST')
  const existing = await tx.goodsReceiptLine.groupBy({
    by: ['purchaseOrderLineId'],
    where: { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, purchaseOrderId: order.id,
      purchaseOrderLineId: { in: requestedIds },
      goodsReceipt: { is: { status: { notIn: ['CANCELLED', 'REJECTED'] } } } },
    _sum: { physicallyReceivedQuantityScaled: true, physicallyReceivedBaseQuantityScaled: true }
  })
  const reservedByLine = new Map(existing.map(row => [row.purchaseOrderLineId, row._sum]))
  const lines: ApprovedReceiptLine[] = []
  for (const input of request.lines) {
    const source = registered.get(input.purchaseOrderLineId)
    if (!source || (source.warehouseId??order.receivingWarehouseId)!==request.warehouseId || !source.approvedQuantityScaled || !source.approvedBaseQuantityScaled ||
      source.allowOverReceiving || !source.approvedAt ||
      source.approvedQuantityScaled <= 0n ||
      source.approvedBaseQuantityScaled <= 0n ||
      source.receivedQuantityScaled > source.approvedQuantityScaled ||
      source.receivedBaseQuantityScaled > source.approvedBaseQuantityScaled ||
      source.receivedQuantityScaled < 0n || source.receivedBaseQuantityScaled < 0n ||
      source.cancelledQuantityScaled !== 0n || source.productId === '' ||
      source.quantityScale < 0 || source.baseQuantityScale < 0) {
      throw new RpcFault('INVALID_REQUEST')
    }
    if (request.confirmGoodAndPost &&
      (source.requiresLotTracking || source.requiresSerialTracking || source.requiresExpiryDate)) {
      throw new RpcFault('INVALID_REQUEST')
    }
    const quantityScaled = BigInt(input.physicallyReceivedQuantityScaled)
    const baseText = convertInventoryQuantityExact({
      quantityScaled: input.physicallyReceivedQuantityScaled,
      quantityScale: source.quantityScale, baseQuantityScale: source.baseQuantityScale,
      numerator: source.conversionNumerator.toString(),
      denominator: source.conversionDenominator.toString()
    })
    if (!baseText || BigInt(baseText) <= 0n) throw new RpcFault('INVALID_REQUEST')
    const baseQuantityScaled = BigInt(baseText)
    const totals = reservedByLine.get(source.id)
    const reserved = totals?.physicallyReceivedQuantityScaled ?? 0n
    const baseReserved = totals?.physicallyReceivedBaseQuantityScaled ?? 0n
    if (reserved < 0n || baseReserved < 0n) throw new RpcFault('CONFLICT')
    if (!source.allowPartialReceipt &&
      (reserved + quantityScaled !== source.approvedQuantityScaled ||
        baseReserved + baseQuantityScaled !== source.approvedBaseQuantityScaled) ||
      reserved + quantityScaled > source.approvedQuantityScaled ||
      baseReserved + baseQuantityScaled > source.approvedBaseQuantityScaled ||
      !order.allowPartialDelivery &&
        (reserved + quantityScaled !== source.approvedQuantityScaled ||
          baseReserved + baseQuantityScaled !== source.approvedBaseQuantityScaled)) {
      throw new RpcFault('CONFLICT')
    }
    lines.push({ source, lineKey: input.lineKey, quantityScaled, baseQuantityScaled })
  }
  return { order, lines }
}
