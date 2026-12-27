// src/main/modules/sales/sales.orders.lifecycle.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesOrderLifecycleBlocker, SalesOrderLifecycleReadiness } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesCustomer, verifySalesWarehouse } from './sales.orders.eligibility'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'

type Tx = Prisma.TransactionClient
type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export async function inspectSalesOrderLifecycle(
  tx: Tx, actor: SalesActor, order: Order, sensitiveRead: boolean
): Promise<SalesOrderLifecycleReadiness> {
  await verifySalesScope(tx, actor, order.legalEntityId, order.branchId)
  await verifySalesCustomer(tx, actor, order.customerPartyId, sensitiveRead)
  const blockers: SalesOrderLifecycleBlocker[] = []
  if (order.status !== 'DRAFT') blockers.push('ORDER_NOT_DRAFT')
  if (order.status !== 'APPROVED') blockers.push('ORDER_NOT_APPROVED')
  if (order.lines.length === 0 || order.lines.length !== order.expectedLineCount ||
    order.expectedLineCount > 100) blockers.push('ORDER_HAS_NO_LINES')
  if (order.taxSummarySnapshot === null || typeof order.taxSummarySnapshot !== 'object' ||
    Array.isArray(order.taxSummarySnapshot) ||
    !('calculationStatus' in order.taxSummarySnapshot) ||
    order.taxSummarySnapshot.calculationStatus !== 'FINAL') blockers.push('TAX_NOT_FINAL')
  if (!order.requiresCreditCheck || order.creditCheckPassed !== true ||
    !order.creditApprovalReference) blockers.push('CREDIT_NOT_VERIFIED')
  if (order.deliveryNoteCount !== 0 || order.invoiceCount !== 0 ||
    order.deliveredLineCount !== 0 || order.invoicedLineCount !== 0) {
    blockers.push('ORDER_HAS_DOWNSTREAM_DOCUMENTS')
  }
  if (order.reservedLineCount !== 0 || order.lines.some((line) =>
    line.reservedQuantityScaled !== 0n || line.allocatedQuantityScaled !== 0n)) {
    blockers.push('ORDER_ALREADY_RESERVED')
  }
  if (!['RESERVE_BEFORE_DELIVERY', 'CHECK_ON_DELIVERY'].includes(order.fulfillmentPolicy) || order.allowBackorder) {
    blockers.push('UNSUPPORTED_FULFILLMENT_POLICY')
  }
  if (order.expiresAt && order.expiresAt <= new Date()) blockers.push('ORDER_EXPIRED')
  if (!order.fulfillmentWarehouseId) blockers.push('CUSTOMER_NOT_ELIGIBLE')
  else for(const warehouseId of new Set(order.lines.map(line=>line.warehouseId??order.fulfillmentWarehouseId!))) await verifySalesWarehouse(tx, actor, order.legalEntityId,order.branchId,warehouseId)
  if (order.lines.some((line) => line.orderedQuantityScaled <= 0n ||
    line.orderedBaseQuantityScaled <= 0n || line.quantityScale < 0 ||
    line.baseQuantityScale < 0 || line.unitPriceScaled <= 0n ||
    line.lineTotalMinor < 0n || line.status !== (order.status === 'DRAFT' ? 'DRAFT' :
      order.status === 'APPROVED' ? 'APPROVED' : order.status === 'CONFIRMED' ? 'CONFIRMED' : line.status))) {
    blockers.push('ORDER_LINE_NOT_ELIGIBLE')
  }
  if (order.lines.some((line) => line.requiresLotTracking ||
    line.requiresSerialTracking || line.requiresExpiryCheck)) blockers.push('STOCK_TRACKING_UNSUPPORTED')
  const approval = await salesOrderApprovalEvidence(tx, actor, order)
  if (approval.kind !== 'APPLIED' && approval.kind !== 'LOCAL') blockers.push('APPROVAL_NOT_APPLIED')
  if (approval.hasActive && order.status === 'DRAFT') blockers.push('ACTIVE_APPROVAL_EXISTS')
  const [notes, invoices, holds, allocations] = await Promise.all([
    tx.deliveryNote.count({ where: { tenantId: actor.tenantId,
      legalEntityId: order.legalEntityId, branchId: order.branchId,
      salesOrderId: order.id } }),
    tx.salesInvoice.count({ where: { tenantId: actor.tenantId,
      legalEntityId: order.legalEntityId, branchId: order.branchId,
      salesOrderId: order.id } }),
    tx.stockReservation.count({ where: { tenantId: actor.tenantId,
      sourceType: 'SALES_ORDER', sourceDocumentId: order.id,
      status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] } } }),
    tx.stockAllocation.count({ where: { tenantId: actor.tenantId,
      sourceDocumentId: order.id,
      status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] } } })
  ])
  if (notes !== 0 || invoices !== 0) blockers.push('ORDER_HAS_DOWNSTREAM_DOCUMENTS')
  if (holds !== 0 || allocations !== 0) blockers.push('ORDER_ALREADY_RESERVED')
  const canCancelDraft = order.status === 'DRAFT' && !approval.hasActive &&
    order.submittedAt === null && order.approvedAt === null &&
    order.confirmedAt === null && order.cancelledAt === null &&
    order.closedAt === null && order.lines.every((line) =>
      line.status === 'DRAFT' && line.cancelledQuantityScaled === 0n &&
      line.deliveredQuantityScaled === 0n && line.invoicedQuantityScaled === 0n) &&
    !blockers.some((issue) => ['ORDER_HAS_NO_LINES', 'ORDER_HAS_DOWNSTREAM_DOCUMENTS',
      'ORDER_ALREADY_RESERVED'].includes(issue))
  return {
    legalEntityId: order.legalEntityId, branchId: order.branchId,
    orderId: order.id, version: order.version, status: order.status,
    canCancelDraft, canSubmitForApproval: false,
    canApplyApproval: false, canConfirm: false,
    approvalEvidence: approval.kind, blockers: [...new Set(blockers)]
  }
}
