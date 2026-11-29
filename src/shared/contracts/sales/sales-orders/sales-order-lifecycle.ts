// src/shared/contracts/sales/sales-orders/sales-order-lifecycle.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryRecord,
  isInventoryUuid, isInventoryVersion, isInventoryCode } from '../../inventory-validation'

export const SALES_ORDER_LIFECYCLE_METHODS = {
  READINESS: 'sales.orders.lifecycle.readiness',
  CANCEL_DRAFT: 'sales.orders.lifecycle.cancel-draft',
  CONFIRM_LOCAL: 'sales.orders.lifecycle.confirm-local'
} as const

export interface SalesOrderLifecycleScope {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
}

export interface CancelDraftSalesOrderRequest extends SalesOrderLifecycleScope {
  readonly version: number
  readonly reasonCode: string
}

export interface ConfirmLocalSalesOrderRequest extends SalesOrderLifecycleScope {
  readonly version: number
  readonly confirmed: true
  readonly acceptsCustomerCredit: true
}

export function isConfirmLocalSalesOrderRequest(value: unknown): value is ConfirmLocalSalesOrderRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'orderId', 'version', 'confirmed', 'acceptsCustomerCredit']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId) &&
    isInventoryVersion(value.version) && value.confirmed === true && value.acceptsCustomerCredit === true
}

export type LocalSalesConfirmationBlocker = 'LOCAL_PERMISSION_REQUIRED' | 'LOCAL_OWNER_REQUIRED' |
  'LOCAL_SETTINGS_DISABLED' | 'LOCAL_ORDER_NOT_READY' | 'LOCAL_CREDIT_POLICY_EXISTS' |
  'LOCAL_TAX_UNSUPPORTED' | 'LOCAL_PRICE_CHANGED' | 'LOCAL_CURRENCY_UNSUPPORTED'

export type SalesOrderLifecycleBlocker =
  | 'ORDER_NOT_DRAFT' | 'ORDER_NOT_APPROVED' | 'ORDER_HAS_NO_LINES'
  | 'TAX_NOT_FINAL' | 'CREDIT_NOT_VERIFIED' | 'CUSTOMER_NOT_ELIGIBLE'
  | 'APPROVAL_NOT_APPLIED' | 'ACTIVE_APPROVAL_EXISTS'
  | 'ORDER_HAS_DOWNSTREAM_DOCUMENTS' | 'ORDER_ALREADY_RESERVED'
  | 'ORDER_LINE_NOT_ELIGIBLE' | 'STOCK_TRACKING_UNSUPPORTED'
  | 'ORDER_EXPIRED' | 'UNSUPPORTED_FULFILLMENT_POLICY'

export interface SalesOrderLifecycleReadiness {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly version: number
  readonly status: string
  readonly canCancelDraft: boolean
  readonly canSubmitForApproval: boolean
  readonly canApplyApproval: boolean
  readonly canConfirm: boolean
  readonly approvalEvidence: 'NONE' | 'ACTIVE' | 'APPROVED' | 'APPLIED' | 'LOCAL'
  readonly localConfirmationBlocker?: LocalSalesConfirmationBlocker | null
  readonly blockers: readonly SalesOrderLifecycleBlocker[]
}

export function isSalesOrderLifecycleScope(value: unknown): value is SalesOrderLifecycleScope {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'orderId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId)
}

export function isCancelDraftSalesOrderRequest(value: unknown): value is CancelDraftSalesOrderRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'orderId', 'version', 'reasonCode']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId) &&
    isInventoryVersion(value.version) && isInventoryCode(value.reasonCode)
}
