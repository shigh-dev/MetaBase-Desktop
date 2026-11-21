// src\shared\contracts\purchase-invoices.ts
import {
  hasOnlyInventoryKeys, isInventoryCode, isInventoryEventKey,
  isInventoryOptional, isInventoryPage, isInventoryRecord,
  isInventoryText, isInventoryTimestamp, isInventoryUuid
} from './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASE_INVOICE_METHODS = {
  LIST: 'purchasing.invoices.list',
  GET: 'purchasing.invoices.get',
  CREATE_FROM_RECEIPT: 'purchasing.invoices.create-from-receipt'
} as const

export const PURCHASE_INVOICE_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'VOIDED', 'CANCELLED'
] as const
export type PurchaseInvoiceStatus = (typeof PURCHASE_INVOICE_STATUSES)[number]

export interface CreatePurchaseInvoiceFromReceiptRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly goodsReceiptId: string
  readonly invoiceCode: string
  readonly idempotencyKey: string
  readonly supplierInvoiceNumber?: string | null
  readonly supplierInvoiceDate?: string | null
  readonly description?: string | null
}

export interface PurchaseInvoiceListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly supplierPartyId?: string
  readonly status?: PurchaseInvoiceStatus
}

export interface PurchaseInvoiceIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}

export interface PurchaseInvoiceSummary {
  readonly id: string
  readonly invoiceCode: string
  readonly status: PurchaseInvoiceStatus
  readonly legalEntityId: string
  readonly branchId: string
  readonly purchaseOrderId: string | null
  readonly supplierPartyId: string
  readonly expectedLineCount: number
  readonly version: number
  readonly invoiceDate: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PurchaseInvoiceLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly goodsReceiptId: string | null
  readonly goodsReceiptLineId: string | null
  readonly purchaseOrderLineId: string | null
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly currencyCode: PurchaseCurrency
  readonly invoicedQuantityScaled: string
  readonly invoicedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly taxMinor: string
  readonly discountMinor: string
  readonly lineTotalMinor: string
}

export interface PurchaseInvoiceRecord extends PurchaseInvoiceSummary {
  readonly source: 'GOODS_RECEIPT'
  readonly goodsReceiptId: string
  readonly supplierInvoiceNumber: string | null
  readonly supplierInvoiceDate: string | null
  readonly description: string | null
  readonly currencyTotals: readonly {
    readonly currencyCode: PurchaseCurrency
    readonly grossMinor: string
    readonly taxMinor: string
    readonly discountMinor: string
    readonly totalMinor: string
  }[]
  readonly lines: readonly PurchaseInvoiceLineRecord[]
}

export interface PurchaseInvoiceListResult {
  readonly items: readonly PurchaseInvoiceSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isCreatePurchaseInvoiceFromReceiptRequest(
  value: unknown
): value is CreatePurchaseInvoiceFromReceiptRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'goodsReceiptId', 'invoiceCode',
    'idempotencyKey', 'supplierInvoiceNumber', 'supplierInvoiceDate', 'description'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.goodsReceiptId) && isInventoryCode(value.invoiceCode) &&
    isInventoryEventKey(value.idempotencyKey) &&
    isInventoryOptional(value, 'supplierInvoiceNumber',
      (item) => item === null || isInventoryText(item, 120)) &&
    isInventoryOptional(value, 'supplierInvoiceDate',
      (item) => item === null || isInventoryTimestamp(item)) &&
    isInventoryOptional(value, 'description',
      (item) => item === null || isInventoryText(item, 1000))
}

export function isPurchaseInvoiceListRequest(value: unknown): value is PurchaseInvoiceListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'page', 'pageSize', 'supplierPartyId', 'status'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryPage(value) &&
    isInventoryOptional(value, 'supplierPartyId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (status) => typeof status === 'string' &&
      PURCHASE_INVOICE_STATUSES.some((candidate) => candidate === status))
}

export function isPurchaseInvoiceIdRequest(value: unknown): value is PurchaseInvoiceIdRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'invoiceId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.invoiceId)
}
