// src\shared\contracts\purchase-return-lifecycle.ts
import type { PurchaseReturnStatus } from './purchase-returns'

export const PURCHASE_RETURN_ALLOWED_STATUS_TRANSITIONS: Readonly<Record<PurchaseReturnStatus,
  readonly PurchaseReturnStatus[]>> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['POSTED', 'CANCELLED'],
  POSTED: [],
  VOIDED: [],
  CANCELLED: []
}

export function isPurchaseReturnStatusTransitionAllowed(
  current: PurchaseReturnStatus, target: PurchaseReturnStatus
): boolean {
  return PURCHASE_RETURN_ALLOWED_STATUS_TRANSITIONS[current].some((value) => value === target)
}
