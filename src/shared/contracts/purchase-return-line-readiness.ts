// src\shared\contracts\purchase-return-line-readiness.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid } from './purchasing-validation'

export const PURCHASE_RETURN_LINE_READINESS_METHODS = {
  CHECK: 'purchase-returns.lines.check-readiness'
} as const

export interface PurchaseReturnLineReadinessRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
}

export interface PurchaseReturnLineReadinessItem {
  readonly lineKey: string
  readonly sourceLineId: string
  readonly sourceValid: true
  readonly stockReady: boolean
  readonly stockIssueCode: 'READY' | 'INSUFFICIENT_AVAILABLE' | 'INVALID_PROJECTION'
}

export interface PurchaseReturnLineReadinessResult {
  readonly returnId: string
  readonly version: number
  readonly status: string
  readonly sourceVerified: true
  readonly stockReady: boolean
  readonly items: readonly PurchaseReturnLineReadinessItem[]
}

export function isPurchaseReturnLineReadinessRequest(
  value: unknown
): value is PurchaseReturnLineReadinessRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.returnId)
}
