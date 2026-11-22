// src\shared\contracts\purchase-return-posting.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid,
  isInventoryVersion } from './purchasing-validation'

export const PURCHASE_RETURN_POSTING_METHODS = {
  POST: 'purchase-returns.returns.post'
} as const

export interface PostPurchaseReturnRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
  readonly version: number
}

export interface PostPurchaseReturnResult {
  readonly returnId: string
  readonly status: 'POSTED'
  readonly version: number
  readonly sourceEventId: string
  readonly postedLineCount: number
  readonly stockMovementIds: readonly string[]
}

export function isPostPurchaseReturnRequest(value: unknown): value is PostPurchaseReturnRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId', 'version'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.returnId) && isInventoryVersion(value.version)
}
