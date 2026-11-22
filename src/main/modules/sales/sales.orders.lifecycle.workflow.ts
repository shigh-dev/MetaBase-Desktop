// src\main\modules\sales\sales.orders.lifecycle.workflow.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CancelDraftSalesOrderRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesActor } from './sales.permission-definitions'
import { fingerprintSalesOrderLines } from './sales.orders.audit'
import { salesOrderSummary } from './sales.orders.data'
import { salesOrderSummarySelect } from './sales.orders.data'
import { inspectSalesOrderLifecycle } from './sales.orders.lifecycle.eligibility'
import { appendSalesLifecycleAudit } from './sales.orders.lifecycle.audit'

type Tx = Prisma.TransactionClient

export async function cancelSalesOrderDraft(
  tx: Tx, actor: SalesActor, input: CancelDraftSalesOrderRequest, sensitiveRead: boolean
) {
  const order = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId
  }, include: { lines: true } })
  if (!order || order.version !== input.version || order.status !== 'DRAFT') {
    throw new RpcFault('CONFLICT')
  }
  const readiness = await inspectSalesOrderLifecycle(tx, actor, order, sensitiveRead)
  if (!readiness.canCancelDraft || order.submittedAt || order.approvedAt || order.confirmedAt ||
    order.cancelledAt || order.closedAt ||
    order.lines.some((line) => line.status !== 'DRAFT' ||
      line.cancelledQuantityScaled !== 0n || line.deliveredQuantityScaled !== 0n ||
      line.invoicedQuantityScaled !== 0n || line.reservedQuantityScaled !== 0n ||
      line.allocatedQuantityScaled !== 0n)) throw new RpcFault('CONFLICT')
  const [activeHolds, activeAllocations, deliveryNotes, invoices] = await Promise.all([
    tx.stockReservation.count({ where: { tenantId: actor.tenantId, sourceType: 'SALES_ORDER',
      sourceDocumentId: order.id, status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] } } }),
    tx.stockAllocation.count({ where: { tenantId: actor.tenantId, sourceDocumentId: order.id,
      status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] } } }),
    tx.deliveryNote.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      branchId: order.branchId, salesOrderId: order.id } }),
    tx.salesInvoice.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      branchId: order.branchId, salesOrderId: order.id } })
  ])
  if (activeHolds !== 0 || activeAllocations !== 0 || deliveryNotes !== 0 ||
    invoices !== 0 || order.deliveryNoteCount !== 0 || order.invoiceCount !== 0) throw new RpcFault('CONFLICT')
  const fingerprint = fingerprintSalesOrderLines(order.lines)
  const now = new Date()
  const changed = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: input.version, status: 'DRAFT',
    deliveryNoteCount: 0, invoiceCount: 0, reservedLineCount: 0
  }, data: { status: 'CANCELLED', cancelledAt: now, cancelledById: actor.userId,
    cancellationReasonCode: input.reasonCode,
    cancelledLineCount: order.lines.length,
    version: { increment: 1 }, updatedById: actor.userId } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  for (const line of order.lines) {
    const result = await tx.salesOrderLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, salesOrderId: order.id,
      id: line.id, version: line.version, status: 'DRAFT'
    }, data: { status: 'CANCELLED', cancelledAt: now,
      cancelledQuantityScaled: line.orderedQuantityScaled,
      version: { increment: 1 }, updatedById: actor.userId } })
    if (result.count !== 1) throw new RpcFault('CONFLICT')
  }
  await appendSalesLifecycleAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: order.id, beforeVersion: order.version, afterVersion: order.version + 1,
    beforeStatus: 'DRAFT', afterStatus: 'CANCELLED', linesDigest: fingerprint
  })
  const after = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: input.version + 1,
    status: 'CANCELLED'
  }, select: salesOrderSummarySelect })
  if (!after) throw new RpcFault('CONFLICT')
  return salesOrderSummary(after)
}
