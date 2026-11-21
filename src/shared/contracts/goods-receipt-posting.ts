// src\shared\contracts\goods-receipt-posting.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid,
  isInventoryVersion } from './purchasing-validation'

export const GOODS_RECEIPT_POST_METHODS = {
  POST: 'purchasing.receipts.post'
} as const

export interface PostGoodsReceiptRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly receiptId: string
  readonly version: number
}

export interface PostedGoodsReceiptResult {
  readonly receiptId: string
  readonly purchaseOrderId: string
  readonly status: 'POSTED'
  readonly version: number
  readonly sourceEventId: string
  readonly postedLineCount: number
  readonly stockMovementIds: readonly string[]
}

export function isPostGoodsReceiptRequest(value: unknown): value is PostGoodsReceiptRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'receiptId', 'version'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.receiptId) && isInventoryVersion(value.version)
}
