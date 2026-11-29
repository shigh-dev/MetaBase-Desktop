// src/shared/contracts/sales/sales-invoices/sales-invoices.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryCode,
  isInventoryEventKey, isInventoryPage, isInventoryRecord,
  isInventoryUuid, isInventoryText } from '../../inventory-validation'

export const SALES_INVOICE_METHODS = {
  LIST: 'sales.invoices.list', GET: 'sales.invoices.get',
  CREATE_DRAFT: 'sales.invoices.create-draft',
  SOURCES: 'sales.invoices.sources'
} as const

export type SalesInvoiceCurrency = 'AFN' | 'USD'

export interface CreateSalesInvoiceDraftRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly deliveryId: string
  readonly invoiceCode?: string
  readonly idempotencyKey: string
}

export interface SalesInvoiceIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}

export interface SalesInvoiceListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly deliveryId?: string
}

export interface SalesInvoiceSummary {
  readonly id: string
  readonly invoiceCode: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly salesOrderId: string | null
  readonly customerNameSnapshot: string
  readonly deliveryNoteId: string | null
  readonly status: string
  readonly expectedLineCount: number
  readonly currencyTotalCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface SalesInvoiceLineRecord {
  readonly id: string
  readonly deliveryNoteLineId: string | null
  readonly salesOrderLineId: string | null
  readonly productId: string
  readonly productVariantId: string
  readonly productName: string
  readonly unitName: string
  readonly warehouseId: string | null
  readonly lineKey: string
  readonly lineNumber: number
  readonly currencyCode: SalesInvoiceCurrency
  readonly quantityScale: number
  readonly invoicedQuantityScaled: string
  readonly invoicedBaseQuantityScaled: string
  readonly unitPriceScaled: string
  readonly grossAmountMinor: string
  readonly discountMinor: string
  readonly taxableAmountMinor: string
  readonly taxMinor: string
  readonly lineTotalMinor: string
}

export interface SalesInvoiceCurrencyRecord {
  readonly currencyCode: SalesInvoiceCurrency
  readonly lineCount: number
  readonly grossAmountMinor: string
  readonly discountMinor: string
  readonly taxableAmountMinor: string
  readonly taxAmountMinor: string
  readonly totalAmountMinor: string
  readonly isFinalized: boolean
}

export interface SalesInvoiceRecord extends SalesInvoiceSummary {
  readonly customerPartyId: string | null
  readonly taxCalculationStatus: 'SOURCE_VERIFIED_INVOICE_PENDING' | 'FINAL'
  readonly financialPostingEnabled: boolean
  readonly lines: readonly SalesInvoiceLineRecord[]
  readonly currencyTotals: readonly SalesInvoiceCurrencyRecord[]
}

export interface SalesInvoiceListResult {
  readonly items: readonly SalesInvoiceSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isCreateSalesInvoiceDraftRequest(value: unknown):
  value is CreateSalesInvoiceDraftRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'deliveryId', 'invoiceCode', 'idempotencyKey']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.deliveryId) &&
    (value.invoiceCode === undefined || isInventoryCode(value.invoiceCode)) && isInventoryEventKey(value.idempotencyKey)
}

export function isSalesInvoiceIdRequest(value: unknown): value is SalesInvoiceIdRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'invoiceId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId)
}

export function isSalesInvoiceListRequest(value: unknown): value is SalesInvoiceListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'page', 'pageSize', 'deliveryId']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) &&
    (value.deliveryId === undefined || isInventoryUuid(value.deliveryId))
}

export interface SalesInvoiceSourceRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly search: string
}
export interface SalesInvoiceSourceOption {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly version: number
  readonly deliveryCode: string
  readonly orderCode: string
  readonly customerName: string
  readonly postedAt: string
}
export interface SalesInvoiceSourceResult {
  readonly items: readonly SalesInvoiceSourceOption[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}
export function isSalesInvoiceSourceRequest(value: unknown): value is SalesInvoiceSourceRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'page', 'pageSize', 'search']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) && value.pageSize <= 25 &&
    isInventoryText(value.search, 120)
}
export function isSalesInvoiceSourceResult(value: unknown, request: SalesInvoiceSourceRequest): value is SalesInvoiceSourceResult {
  if (!isInventoryRecord(value) || !Array.isArray(value.items) || value.page !== request.page || value.pageSize !== request.pageSize ||
    typeof value.total !== 'number' || !Number.isSafeInteger(value.total) || value.total < 0 ||
    value.totalPages !== Math.ceil(value.total / request.pageSize) || value.items.length > request.pageSize || value.items.length > value.total) return false
  const seen = new Set<string>()
  return value.items.every((item: unknown) => {
    if (!isInventoryRecord(item) || !isInventoryUuid(item.id) || seen.has(item.id) ||
      item.legalEntityId !== request.legalEntityId || item.branchId !== request.branchId ||
      typeof item.version !== 'number' || !Number.isSafeInteger(item.version) || item.version < 1 ||
      !isInventoryCode(item.deliveryCode) || !isInventoryCode(item.orderCode) ||
      !isInventoryText(item.customerName, 512, true) || typeof item.postedAt !== 'string' || !Number.isFinite(Date.parse(item.postedAt))) return false
    seen.add(item.id)
    return true
  })
}
