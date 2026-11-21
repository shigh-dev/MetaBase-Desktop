// Repo: src/shared/contracts/purchase-order-workflow.ts
import type { PurchaseOrderStatus } from './purchase-orders'

export const PURCHASE_ORDER_TERMINAL = [
  'REJECTED', 'CANCELLED', 'CLOSED'
] as const satisfies readonly PurchaseOrderStatus[]

export function canEditPurchaseOrderDraft(status: PurchaseOrderStatus): boolean {
  return status === 'DRAFT'
}

export function canSubmitPurchaseOrder(status: PurchaseOrderStatus, lines: number): boolean {
  return status === 'DRAFT' && Number.isSafeInteger(lines) && lines > 0
}

/** Review and receipt must be authorized by their source-owned workflows, not UI flags. */
export function canReceivePurchaseOrder(status: PurchaseOrderStatus): boolean {
  return status === 'APPROVED' || status === 'SENT' || status === 'PARTIALLY_RECEIVED'
}

export function isClosedPurchaseOrder(status: PurchaseOrderStatus): boolean {
  return PURCHASE_ORDER_TERMINAL.some((entry) => entry === status) || status === 'RECEIVED'
}
