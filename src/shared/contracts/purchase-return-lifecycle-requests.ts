// src/shared/contracts/purchase-return-lifecycle-requests.ts
import { hasOnlyInventoryKeys, isInventoryCode, isInventoryRecord,
  isInventoryUuid, isInventoryVersion } from './purchasing-validation'

export const PURCHASE_RETURN_LIFECYCLE_METHODS = {
  TRANSITION: 'purchase-returns.returns.transition'
} as const

export const PURCHASE_RETURN_LIFECYCLE_ACTIONS = [
  'SUBMIT', 'APPLY_APPROVAL', 'CANCEL_DRAFT', 'CONFIRM_LOCAL'
] as const

export type PurchaseReturnLifecycleAction =
  (typeof PURCHASE_RETURN_LIFECYCLE_ACTIONS)[number]

export interface PurchaseReturnLifecycleRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
  readonly version: number
  readonly action: PurchaseReturnLifecycleAction
  readonly reasonCode?: string
  readonly confirmed?: true
}

export function isPurchaseReturnLifecycleRequest(
  value: unknown
): value is PurchaseReturnLifecycleRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId', 'version', 'action', 'reasonCode', 'confirmed'
  ]) || !isInventoryUuid(value.legalEntityId) || !isInventoryUuid(value.branchId) ||
    !isInventoryUuid(value.returnId) || !isInventoryVersion(value.version) ||
    typeof value.action !== 'string' || !PURCHASE_RETURN_LIFECYCLE_ACTIONS.some(
      (action) => action === value.action
    )) return false
  if (value.action === 'CONFIRM_LOCAL') return value.confirmed === true && !Object.hasOwn(value, 'reasonCode')
  if (Object.hasOwn(value, 'confirmed')) return false
  return value.action === 'CANCEL_DRAFT' ? isInventoryCode(value.reasonCode) :
    !Object.hasOwn(value, 'reasonCode')
}
