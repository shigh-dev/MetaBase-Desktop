// src/shared/contracts/purchase-order-lifecycle-requests.ts
import { hasOnlyInventoryKeys, isInventoryCode, isInventoryRecord,
  isInventoryUuid, isInventoryVersion } from './purchasing-validation'

export const PURCHASE_ORDER_LIFECYCLE_METHODS = {
  TRANSITION: 'purchasing.orders.transition'
} as const

export const PURCHASE_ORDER_ACTIONS = [
  'SUBMIT', 'APPLY_APPROVAL', 'MARK_SENT', 'CANCEL_DRAFT', 'CONFIRM_LOCAL'
] as const

export type PurchaseOrderAction = (typeof PURCHASE_ORDER_ACTIONS)[number]

export interface PurchaseOrderTransitionRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly version: number
  readonly action: PurchaseOrderAction
  readonly reasonCode?: string
}

export function isPurchaseOrderTransitionRequest(value: unknown): value is PurchaseOrderTransitionRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'orderId', 'version', 'action', 'reasonCode'
  ]) || !isInventoryUuid(value.legalEntityId) || !isInventoryUuid(value.branchId) ||
    !isInventoryUuid(value.orderId) || !isInventoryVersion(value.version) ||
    typeof value.action !== 'string' ||
    !PURCHASE_ORDER_ACTIONS.some((action) => action === value.action)) return false
  return value.action === 'CANCEL_DRAFT' ?
    isInventoryCode(value.reasonCode) : !Object.hasOwn(value, 'reasonCode')
}
