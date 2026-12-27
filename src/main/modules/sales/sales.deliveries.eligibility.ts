// src/main/modules/sales/sales.deliveries.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from
  '../../../shared/contracts/sales/sales-validation'
import type { CreateSalesDeliveryDraftRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesWarehouse, verifySalesCustomer } from
  './sales.orders.eligibility'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'

type Tx = Prisma.TransactionClient
type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export interface SalesDeliveryDraftSourceLine {
  readonly source: Order['lines'][number]
  readonly quantity: bigint
  readonly baseQuantity: bigint
}

export async function verifyDeliveryDraftSource(
  tx: Tx, actor: SalesActor, input: CreateSalesDeliveryDraftRequest,
  canViewSensitive: boolean
): Promise<{ order: Order; lines: readonly SalesDeliveryDraftSourceLine[] }> {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const order = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId
  }, include: { lines: true } })
  if (!order || (input.orderVersion !== undefined && order.version !== input.orderVersion) || !['CONFIRMED','PARTIALLY_DELIVERED'].includes(order.status) || !order.confirmedAt ||
    !order.approvedAt || !order.approvalReference || !order.confirmedById ||
    !order.requiresApproval || !order.creditCheckPassed ||
    order.deliveryNoteCount < 0 || order.lines.length !== order.expectedLineCount ||
    order.fulfillmentPolicy !== 'CHECK_ON_DELIVERY') throw new RpcFault('CONFLICT')
  if (!order.taxSummarySnapshot || typeof order.taxSummarySnapshot !== 'object' ||
    Array.isArray(order.taxSummarySnapshot) ||
    (order.taxSummarySnapshot as Record<string, unknown>).finalTaxDetermined !== true ||
    (order.taxSummarySnapshot as Record<string, unknown>).calculationStatus === 'PENDING') {
    throw new RpcFault('CONFLICT')
  }
  const evidence = await salesOrderApprovalEvidence(tx, actor, order)
  if (evidence.kind !== 'APPLIED' && evidence.kind !== 'LOCAL') throw new RpcFault('ACCESS_DENIED')
  await verifySalesCustomer(tx, actor, order.customerPartyId, canViewSensitive)
  await verifySalesWarehouse(tx, actor, order.legalEntityId,
    order.branchId, input.warehouseId)
  const warehouse = await tx.warehouse.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, id: input.warehouseId
  }, select: { requireLocationTracking: true, requireBinTracking: true } })
  if (!warehouse || warehouse.requireLocationTracking || warehouse.requireBinTracking) {
    throw new RpcFault('CONFLICT')
  }
  if (!order.allowPartialDelivery && input.lines.length !== order.lines.filter(line=>(line.warehouseId??order.fulfillmentWarehouseId)===input.warehouseId).length) {
    throw new RpcFault('CONFLICT')
  }
  const sourceLines = new Map(order.lines.map((line) => [line.id, line]))
  const requested: SalesDeliveryDraftSourceLine[] = []
  for (const inputLine of input.lines) {
    const line = sourceLines.get(inputLine.salesOrderLineId)
    if (!line || (line.warehouseId??order.fulfillmentWarehouseId)!==input.warehouseId || line.status !== 'CONFIRMED' || !line.isStockItem ||
      !line.requiresDelivery || line.requiresLotTracking ||
      line.requiresSerialTracking || line.requiresExpiryCheck ||
      line.preferredLotId || line.preferredSerialNumberId ||
      line.confirmedQuantityScaled === null || line.confirmedBaseQuantityScaled === null ||
      line.orderedQuantityScaled !== line.confirmedQuantityScaled ||
      line.orderedBaseQuantityScaled !== line.confirmedBaseQuantityScaled ||
      line.quantityScale < 0 || line.quantityScale > 18 ||
      line.baseQuantityScale < 0 || line.baseQuantityScale > 18 ||
      line.conversionNumerator <= 0n || line.conversionDenominator <= 0n ||
      line.reservedQuantityScaled !== 0n || line.allocatedQuantityScaled !== 0n ||
      line.deliveredQuantityScaled !== 0n || line.cancelledQuantityScaled !== 0n ||
      line.invoicedQuantityScaled !== 0n) throw new RpcFault('CONFLICT')
    const base = convertInventoryQuantityExact({
      quantityScaled: inputLine.requestedQuantityScaled,
      quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    })
    if (base === null || BigInt(base) <= 0n) throw new RpcFault('INVALID_REQUEST')
    if ((!line.allowPartialDelivery || !order.allowPartialDelivery) &&
      BigInt(inputLine.requestedQuantityScaled) !== line.confirmedQuantityScaled) {
      throw new RpcFault('CONFLICT')
    }
    requested.push({ source: line, quantity: BigInt(inputLine.requestedQuantityScaled),
      baseQuantity: BigInt(base) })
  }
  const previous = await tx.deliveryNoteLine.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, salesOrderId: order.id,
    status: { not: 'CANCELLED' }, deliveryNote: { is: { status: { not: 'CANCELLED' } } }
  }, select: { salesOrderLineId: true, requestedQuantityScaled: true,
    requestedBaseQuantityScaled: true }, take: 1001 })
  if (previous.length > 1000) throw new RpcFault('CONFLICT')
  for (const line of requested) {
    const already = previous.filter((prior) => prior.salesOrderLineId === line.source.id)
    const previousQuantity = already.reduce((sum, prior) => sum + prior.requestedQuantityScaled, 0n)
    const previousBase = already.reduce((sum, prior) => sum + prior.requestedBaseQuantityScaled, 0n)
    if (previousQuantity + line.quantity > line.source.confirmedQuantityScaled! ||
      previousBase + line.baseQuantity > line.source.confirmedBaseQuantityScaled!) {
      throw new RpcFault('CONFLICT')
    }
  }
  return { order, lines: requested }
}
