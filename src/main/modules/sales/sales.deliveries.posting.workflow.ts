// src/main/modules/sales/sales.deliveries.posting.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { OperationFault } from '../../platform/ipc/operation-fault'
import { nextOpeningTime } from '../inventory/inventory.opening.valuation'
import type { PostSalesDeliveryRequest, PostSalesDeliveryResult } from
  '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesCustomer, verifySalesWarehouse } from
  './sales.orders.eligibility'
import { convertInventoryQuantityExact } from
  '../../../shared/contracts/sales/sales-validation'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'
import { verifyAppliedSalesDeliveryApproval, approveLocalSalesDelivery } from './sales.deliveries.posting.approval'
import { postSalesDeliveryIssueLine } from './sales.deliveries.posting.ledger'
import { appendSalesDeliveryStockAudit } from './sales.deliveries.posting.audit'

type Tx = Prisma.TransactionClient

export async function postSalesDeliveryStock(
  tx: Tx, actor: SalesActor, input: PostSalesDeliveryRequest,
  sensitiveRead: boolean
): Promise<PostSalesDeliveryResult> {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  let note = await tx.deliveryNote.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.deliveryId
  }, include: { lines: true } })
  if (!note || !note.salesOrderId || note.source !== 'SALES_ORDER' ||
    note.sourceDocumentType !== 'SALES_ORDER' ||
    note.sourceDocumentId !== note.salesOrderId ||
    note.expectedLineCount < 1 || note.expectedLineCount > 100 ||
    note.lines.length !== note.expectedLineCount ||
    note.cancelledAt !== null || note.requiresApproval !== true) {
    throw new RpcFault('CONFLICT')
  }
  await verifySalesCustomer(tx, actor, note.customerPartyId, sensitiveRead)
  await verifySalesWarehouse(tx, actor, note.legalEntityId,
    note.branchId, note.warehouseId)
  if (note.version !== input.version) throw new RpcFault('CONFLICT')
  const local = input.confirmed === true
  if (local) note = await approveLocalSalesDelivery(tx, actor, note)
  if (!note.salesOrderId || note.status !== 'APPROVED' ||
    note.postedAt !== null || note.firstPostedAt !== null ||
    note.postedLineCount !== 0 || !note.approvedAt ||
    !note.approvedById || !note.createdById ||
    (!local && (note.createdById === note.approvedById || note.approvalReference?.startsWith('LOCAL-DN:')))) throw new RpcFault('CONFLICT')
  await verifyAppliedSalesDeliveryApproval(tx, actor, note)
  const order = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, id: note.salesOrderId,
    customerPartyId: note.customerPartyId
  }, include: { lines: true } })
  if (!order || !['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(order.status) ||
    order.fulfillmentPolicy !== 'CHECK_ON_DELIVERY' ||
    !order.creditCheckPassed || !order.confirmedAt ||
    !order.approvedAt || !order.approvalReference ||
    !order.taxSummarySnapshot || typeof order.taxSummarySnapshot !== 'object' ||
    Array.isArray(order.taxSummarySnapshot) ||
    (order.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined !== true ||
    order.lines.length !== order.expectedLineCount ||
    order.allowBackorder) throw new RpcFault('CONFLICT')
  const orderApproval = await salesOrderApprovalEvidence(tx, actor, order)
  if (local ? orderApproval.kind !== 'LOCAL' : orderApproval.kind !== 'APPLIED') throw new RpcFault('ACCESS_DENIED')
  if (local) {
    const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: note.legalEntityId },
      select: { functionalCurrencyCode: true } })
    if (!settings || new Set(order.lines.map(line=>line.currencyCode)).size!==1) throw new RpcFault('CONFLICT')
  }
  const existing = await tx.stockMovement.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, OR: [
      { sourceType: 'DELIVERY_NOTE', sourceDocumentId: note.id },
      { sourceEventId: note.id }
    ]
  }, select: { id: true } })
  if (existing) throw new RpcFault('CONFLICT')
  const orderLines = new Map(order.lines.map((line) => [line.id, line]))
  const consumed = new Map<string, { delivered: bigint; base: bigint }>()
  const sourceKeys = new Set<string>()
  const stockKeys = new Set<string>()
  const sorted = [...note.lines].sort((a, b) => a.lineNumber - b.lineNumber)
  for (const line of sorted) {
    const source = line.salesOrderLineId ? orderLines.get(line.salesOrderLineId) : null
    if (!source || (source.warehouseId??order.fulfillmentWarehouseId)!==note.warehouseId || line.salesOrderId !== order.id ||
      line.lineKey !== source.lineKey || sourceKeys.has(line.lineKey) ||
      line.productId !== source.productId ||
      line.productVariantId !== source.productVariantId ||
      line.unitId !== source.unitId || line.unitOwnerKey !== source.unitOwnerKey ||
      line.quantityScale !== source.quantityScale ||
      line.baseQuantityScale !== source.baseQuantityScale ||
      line.conversionNumerator !== source.conversionNumerator ||
      line.conversionDenominator !== source.conversionDenominator ||
      source.confirmedQuantityScaled === null ||
      source.confirmedBaseQuantityScaled === null ||
      line.requestedQuantityScaled <= 0n || line.requestedBaseQuantityScaled <= 0n ||
      convertInventoryQuantityExact({
        quantityScaled: line.requestedQuantityScaled.toString(),
        quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
        numerator: line.conversionNumerator.toString(),
        denominator: line.conversionDenominator.toString()
      }) !== line.requestedBaseQuantityScaled.toString() ||
      source.reservedQuantityScaled !== 0n || source.allocatedQuantityScaled !== 0n ||
      source.cancelledQuantityScaled !== 0n ||
      source.deliveredQuantityScaled + line.requestedQuantityScaled >
        source.confirmedQuantityScaled ||
      source.deliveredBaseQuantityScaled + line.requestedBaseQuantityScaled >
        source.confirmedBaseQuantityScaled) throw new RpcFault('CONFLICT')
    const stockKey = `${line.productId}:${line.productVariantId}`
    if (stockKeys.has(stockKey)) throw new OperationFault('SALES_ORDER_BLOCKED','DUPLICATE_STOCK_DIMENSION_IN_DELIVERY')
    stockKeys.add(stockKey)
    sourceKeys.add(line.lineKey)
    consumed.set(source.id, { delivered: line.requestedQuantityScaled,
      base: line.requestedBaseQuantityScaled })
  }
  const keys = [...sourceKeys]
  const [reservation, allocation] = await Promise.all([
    tx.stockReservation.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
      branchId: note.branchId, sourceType: 'SALES_ORDER', sourceDocumentId: order.id,
      sourceLineKey: { in: keys },
      status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] }
    }, select: { id: true } }),
    tx.stockAllocation.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
      branchId: note.branchId, sourceDocumentId: order.id,
      sourceLineKey: { in: keys },
      status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] }
    }, select: { id: true } })
  ])
  if (reservation || allocation) throw new RpcFault('CONFLICT')
  // The weighted-average replay requires strictly increasing timestamps per stock dimension.
  // A same-millisecond sale must not poison the ledger for the following sale.
  const lastMovement = await tx.stockMovement.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId, branchId: note.branchId, warehouseId: note.warehouseId,
    OR: sorted.map(line => ({productId:line.productId, productVariantId:line.productVariantId, unitId:line.unitId}))
  }, orderBy: [{postedAt:'desc'},{id:'desc'}], select:{postedAt:true} })
  const now = await nextOpeningTime(lastMovement?.postedAt.getTime() ?? -1)
  const movementIds: string[] = []
  for (const line of sorted) {
    movementIds.push(await postSalesDeliveryIssueLine(tx, actor, note, line, now, true))
    const source = orderLines.get(line.salesOrderLineId!)!
    const delta = consumed.get(source.id)!
    const updated = await tx.salesOrderLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
      branchId: note.branchId, salesOrderId: order.id,
      id: source.id, version: source.version,
      deliveredQuantityScaled: source.deliveredQuantityScaled
    }, data: {
      deliveredQuantityScaled: { increment: delta.delivered },
      deliveredBaseQuantityScaled: { increment: delta.base },
      status: source.deliveredQuantityScaled + delta.delivered ===
        source.confirmedQuantityScaled ? 'DELIVERED' : 'PARTIALLY_DELIVERED',
      firstDeliveredAt: source.firstDeliveredAt ?? now, lastDeliveredAt: now,
      updatedById: actor.userId, version: { increment: 1 }
    } })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
  }
  const deliveredCount = order.lines.filter((line) => {
    const delta = consumed.get(line.id)?.delivered ?? 0n
    return line.confirmedQuantityScaled !== null &&
      line.deliveredQuantityScaled + delta === line.confirmedQuantityScaled
  }).length
  const orderChanged = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, id: order.id, version: order.version,
    status: order.status
  }, data: {
    deliveredLineCount: deliveredCount,
    status: deliveredCount === order.lines.length ? 'DELIVERED' : 'PARTIALLY_DELIVERED',
    firstDeliveredAt: order.firstDeliveredAt ?? now, lastDeliveredAt: now,
    updatedById: actor.userId, version: { increment: 1 }
  } })
  if (orderChanged.count !== 1) throw new RpcFault('CONFLICT')
  const changed = await tx.deliveryNote.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, id: note.id, status: 'APPROVED',
    version: note.version, postedLineCount: 0
  }, data: { status: 'POSTED', postedLineCount: sorted.length,
    firstPostedAt: now, postedAt: now, postedById: actor.userId,
    sourceEventId: note.id, updatedById: actor.userId,
    version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await appendSalesDeliveryStockAudit(tx, actor, {
    legalEntityId: note.legalEntityId, branchId: note.branchId,
    deliveryId: note.id, beforeVersion: note.version, afterVersion: note.version + 1,
    movementIds, sourceOrderId: order.id
  })
  return { deliveryId: note.id, status: 'POSTED', version: note.version + 1,
    stockMovementIds: movementIds }
}
