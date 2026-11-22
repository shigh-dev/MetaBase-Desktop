// src\main\modules\sales\sales.orders.reservations.sources.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'
import { salesOrderApprovalEvidence } from './sales.orders.lifecycle.approval'

type Tx = Prisma.TransactionClient
type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export async function inspectSalesReservationSource(
  tx: Tx, actor: SalesActor, order: Order
): Promise<readonly ('ORDER_NOT_CONFIRMED' | 'APPROVAL_NOT_APPLIED' |
  'TAX_OR_CREDIT_PENDING' | 'UNSUPPORTED_FULFILLMENT_POLICY')[]> {
  const blockers: ('ORDER_NOT_CONFIRMED' | 'APPROVAL_NOT_APPLIED' |
    'TAX_OR_CREDIT_PENDING' | 'UNSUPPORTED_FULFILLMENT_POLICY')[] = []
  if (order.status !== 'CONFIRMED' && order.status !== 'PARTIALLY_RESERVED') {
    blockers.push('ORDER_NOT_CONFIRMED')
  }
  if (order.fulfillmentPolicy !== 'RESERVE_BEFORE_DELIVERY' || order.allowBackorder) {
    blockers.push('UNSUPPORTED_FULFILLMENT_POLICY')
  }
  if (!order.requiresApproval || !order.approvedAt || !order.approvedById ||
    !order.confirmedAt || !order.confirmedById || !order.approvalReference) {
    blockers.push('APPROVAL_NOT_APPLIED')
  } else {
    const evidence = await salesOrderApprovalEvidence(tx, actor, order)
    if (evidence.kind !== 'APPLIED') blockers.push('APPROVAL_NOT_APPLIED')
  }
  if (!order.requiresCreditCheck || order.creditCheckPassed !== true ||
    !order.creditApprovalReference || !order.taxSummarySnapshot ||
    typeof order.taxSummarySnapshot !== 'object' ||
    Array.isArray(order.taxSummarySnapshot) ||
    !('calculationStatus' in order.taxSummarySnapshot) ||
    order.taxSummarySnapshot.calculationStatus !== 'FINAL') {
    blockers.push('TAX_OR_CREDIT_PENDING')
  }
  if (order.expectedLineCount < 1 || order.expectedLineCount !== order.lines.length ||
    order.lines.length > 100 || order.lines.some((line) =>
      line.salesOrderId !== order.id || line.tenantId !== actor.tenantId ||
      line.legalEntityId !== order.legalEntityId || line.branchId !== order.branchId)) {
    throw new RpcFault('CONFLICT')
  }
  return blockers
}
