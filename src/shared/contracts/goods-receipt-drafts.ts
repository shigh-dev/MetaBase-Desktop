// src/shared/contracts/goods-receipt-drafts.ts
import type { PurchaseCurrency } from './purchasing-validation'
import { hasOnlyInventoryKeys, isInventoryCode, isInventoryEventKey,
  isInventoryOptional, isInventoryPage, isInventoryPositiveInt64,
  isInventoryRecord, isInventoryText, isInventoryUuid } from './purchasing-validation'

export const GOODS_RECEIPT_DRAFT_METHODS = {
  LIST: 'purchasing.receipts.list',
  GET: 'purchasing.receipts.get',
  CREATE: 'purchasing.receipts.create'
} as const

export interface GoodsReceiptDraftLine {
  readonly lineKey: string
  readonly purchaseOrderLineId: string
  readonly physicallyReceivedQuantityScaled: string
}

export interface CreateGoodsReceiptDraftRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly purchaseOrderId: string
  readonly warehouseId: string
  readonly receiptCode?: string
  readonly confirmGoodAndPost?: true
  readonly idempotencyKey: string
  readonly lines: readonly GoodsReceiptDraftLine[]
}

export interface GoodsReceiptDraftIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly receiptId: string
}

export const GOODS_RECEIPT_DRAFT_STATUSES = [
  'DRAFT', 'IN_PROGRESS', 'PENDING_INSPECTION', 'PENDING_APPROVAL', 'APPROVED',
  'PARTIALLY_POSTED', 'POSTED', 'REJECTED', 'CANCELLED'
] as const

export type GoodsReceiptDraftStatus = (typeof GOODS_RECEIPT_DRAFT_STATUSES)[number]

export interface GoodsReceiptDraftListFilters {
  readonly search?: string
  readonly status?: GoodsReceiptDraftStatus
}

export function isGoodsReceiptDraftListFilters(value: unknown): value is GoodsReceiptDraftListFilters {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['search', 'status']) &&
    isInventoryOptional(value, 'search', item => isInventoryText(item, 100)) &&
    isInventoryOptional(value, 'status', item => GOODS_RECEIPT_DRAFT_STATUSES.some(status => status === item))
}

export interface GoodsReceiptDraftListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly purchaseOrderId?: string
}

export interface GoodsReceiptDraftLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly purchaseOrderLineId: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly productName?: string
  readonly productCode?: string | null
  readonly variantName?: string | null
  readonly unitName?: string | null
  readonly currencyCode: PurchaseCurrency
  readonly physicallyReceivedQuantityScaled: string
  readonly physicallyReceivedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly status: string
  readonly version: number
}

export interface GoodsReceiptDraftSummary {
  readonly id: string
  readonly receiptCode: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly purchaseOrderId: string
  readonly status: string
  readonly purchaseOrderCode?: string
  readonly supplierName?: string
  readonly warehouseName?: string
  readonly expectedLineCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface GoodsReceiptDraftRecord extends GoodsReceiptDraftSummary {
  readonly lines: readonly GoodsReceiptDraftLineRecord[]
}

export interface GoodsReceiptDraftListResult {
  readonly items: readonly GoodsReceiptDraftSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isGoodsReceiptDraftLine(value: unknown): value is GoodsReceiptDraftLine {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'lineKey', 'purchaseOrderLineId', 'physicallyReceivedQuantityScaled'
  ]) && isInventoryEventKey(value.lineKey) && isInventoryUuid(value.purchaseOrderLineId) &&
    isInventoryPositiveInt64(value.physicallyReceivedQuantityScaled)
}

export function isCreateGoodsReceiptDraftRequest(value: unknown): value is CreateGoodsReceiptDraftRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'purchaseOrderId', 'warehouseId',
    'receiptCode', 'confirmGoodAndPost', 'idempotencyKey', 'lines'
  ]) || !isInventoryUuid(value.legalEntityId) || !isInventoryUuid(value.branchId) ||
    !isInventoryUuid(value.purchaseOrderId) || !isInventoryUuid(value.warehouseId) ||
    !isInventoryOptional(value, 'receiptCode', isInventoryCode) ||
    !isInventoryOptional(value, 'confirmGoodAndPost', v => v === true) || !isInventoryEventKey(value.idempotencyKey) ||
    !Array.isArray(value.lines) || value.lines.length < 1 || value.lines.length > 100 ||
    !value.lines.every(isGoodsReceiptDraftLine)) return false
  const lines: GoodsReceiptDraftLine[] = value.lines
  return new Set(lines.map((line) => line.lineKey)).size === lines.length &&
    new Set(lines.map((line) => line.purchaseOrderLineId.toLowerCase())).size === lines.length
}

export function isGoodsReceiptDraftIdRequest(value: unknown): value is GoodsReceiptDraftIdRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'receiptId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.receiptId)
}

export function isGoodsReceiptDraftListRequest(value: unknown): value is GoodsReceiptDraftListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'page', 'pageSize', 'purchaseOrderId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryPage(value) && isInventoryOptional(value, 'purchaseOrderId', isInventoryUuid)
}
