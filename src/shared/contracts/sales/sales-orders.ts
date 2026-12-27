// src/shared/contracts/sales/sales-orders.ts
import {
  hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryCode,
  isInventoryEventKey, isInventoryOptional, isInventoryPage,
  isInventoryRecord, isInventoryScale, isInventoryTimestamp,
  isInventoryUuid, isInventoryVersion, isSalesCurrency,
  isSalesDraftQuantity, isSalesExactBaseQuantity, isSalesOptionalNote
} from './sales-validation'
import { isInvoiceManualPrice, type InvoiceManualPrice } from '../invoice-line-selection'
import type { SalesCurrency } from './sales-validation'
import type { SalesDraftCurrencyTotal } from './sales-draft-totals'

export const SALES_ORDER_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PARTIALLY_RESERVED',
  'RESERVED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'PARTIALLY_INVOICED',
  'INVOICED', 'REJECTED', 'CANCELLED', 'CLOSED'
] as const
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number]

export const SALES_ORDER_METHODS = {
  LIST: 'sales.orders.list',
  GET: 'sales.orders.get',
  CREATE: 'sales.orders.create',
  REPLACE_DRAFT: 'sales.orders.replace-draft',
  OPTIONS: 'sales.orders.options',
  UNITS: 'sales.orders.units',
  QUOTE: 'sales.orders.quote'
} as const

export interface SalesOrderLineDraft {
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly currencyCode: SalesCurrency
  readonly orderedQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly priceListId?: string | null
  readonly warehouseId?: string
  readonly manualPrice?: InvoiceManualPrice
}

export interface SalesOrderDraftFields {
  readonly customerPartyId: string
  readonly fulfillmentWarehouseId: string
  readonly orderDate?: string
  readonly requestedDeliveryAt?: string | null
  readonly description?: string | null
  readonly allowPartialDelivery?: boolean
  readonly lines: readonly SalesOrderLineDraft[]
}

export interface CreateSalesOrderRequest extends SalesOrderDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderCode?: string
  readonly idempotencyKey: string
}

export interface ReplaceDraftSalesOrderRequest extends SalesOrderDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly version: number
}

export interface SalesOrderIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
}

export interface SalesOrderListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly customerPartyId?: string
  readonly status?: SalesOrderStatus
}

export interface SalesOrderSummary {
  readonly id: string
  readonly orderCode: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly customerPartyId: string
  readonly fulfillmentWarehouseId: string | null
  readonly status: SalesOrderStatus
  readonly orderDate: string
  readonly expectedLineCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface SalesOrderLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly status: string
  readonly productId: string
  readonly productVariantId: string
  readonly productNameSnapshot: string
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly currencyCode: SalesCurrency
  readonly orderedQuantityScaled: string
  readonly orderedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly lineTotalMinor: string
  readonly priceListId: string | null
  readonly priceListName: string | null
  readonly warehouseId?: string | null
  readonly warehouseName?: string | null
  readonly priceSelectionMode?: "LIST" | "MANUAL" | null
  readonly priceListItemIdSnapshot: string | null
  readonly version: number
}

export interface SalesOrderRecord extends SalesOrderSummary {
  readonly description: string | null
  readonly requestedDeliveryAt: string | null
  readonly allowPartialDelivery: boolean
  readonly requiresApproval: boolean
  readonly requiresCreditCheck: boolean
  readonly taxCalculationStatus: 'PENDING'
  readonly currencyTotalsSnapshot: readonly SalesDraftCurrencyTotal[]
  readonly lines: readonly SalesOrderLineRecord[]
}

export interface SalesOrderListResult {
  readonly items: readonly SalesOrderSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

const lineKeys = [
  'lineKey', 'productId', 'productVariantId', 'unitId', 'currencyCode',
  'orderedQuantityScaled', 'quantityScale', 'baseQuantityScale',
  'conversionNumerator', 'conversionDenominator', 'priceListId', 'warehouseId', 'manualPrice'
] as const

const draftKeys = [
  'customerPartyId', 'fulfillmentWarehouseId', 'orderDate',
  'requestedDeliveryAt', 'description', 'allowPartialDelivery', 'lines'
] as const

export function isSalesOrderLineDraft(value: unknown): value is SalesOrderLineDraft {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, lineKeys) ||
    !isInventoryEventKey(value.lineKey) || !isInventoryUuid(value.productId) ||
    !isInventoryUuid(value.productVariantId) || !isInventoryUuid(value.unitId) ||
    !isSalesCurrency(value.currencyCode) ||
    !isSalesDraftQuantity(value.orderedQuantityScaled) ||
    !isInventoryScale(value.quantityScale) ||
    !isInventoryScale(value.baseQuantityScale) ||
    !isSalesDraftQuantity(value.conversionNumerator) ||
    !isSalesDraftQuantity(value.conversionDenominator) ||
    !isInventoryOptional(value, 'priceListId', (v) => v === null || isInventoryUuid(v)) ||
    !isInventoryOptional(value, 'warehouseId', isInventoryUuid) ||
    !isInventoryOptional(value, 'manualPrice', isInvoiceManualPrice) ||
    (Object.hasOwn(value,'manualPrice') && value.priceListId != null)) {
    return false
  }
  return isSalesExactBaseQuantity({
    orderedQuantityScaled: value.orderedQuantityScaled,
    quantityScale: value.quantityScale,
    baseQuantityScale: value.baseQuantityScale,
    conversionNumerator: value.conversionNumerator,
    conversionDenominator: value.conversionDenominator
  }) !== null
}

export function isSalesOrderDraftFields(value: unknown): value is SalesOrderDraftFields {
  if (!isInventoryRecord(value) || !isInventoryUuid(value.customerPartyId) ||
    !isInventoryUuid(value.fulfillmentWarehouseId) ||
    !isInventoryOptional(value, 'orderDate', isInventoryTimestamp) ||
    !isInventoryOptional(value, 'requestedDeliveryAt',
      (v) => v === null || isInventoryTimestamp(v)) ||
    !isInventoryOptional(value, 'description', (v) => isSalesOptionalNote(v)) ||
    !isInventoryOptional(value, 'allowPartialDelivery', (v) => typeof v === 'boolean') ||
    !Array.isArray(value.lines) || value.lines.length < 1 || value.lines.length > 100 ||
    !value.lines.every(isSalesOrderLineDraft)) return false
  return new Set(value.lines.map((line: SalesOrderLineDraft) => line.lineKey)).size === value.lines.length
}

export function isCreateSalesOrderRequest(value: unknown): value is CreateSalesOrderRequest {
  return isSalesOrderDraftFields(value) && isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, [...draftKeys, 'legalEntityId', 'branchId', 'orderCode', 'idempotencyKey']) &&
    isInventoryBranchScope(value) && isInventoryOptional(value, 'orderCode', isInventoryCode) &&
    isInventoryEventKey(value.idempotencyKey)
}

export function isReplaceDraftSalesOrderRequest(value: unknown): value is ReplaceDraftSalesOrderRequest {
  return isSalesOrderDraftFields(value) && isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, [...draftKeys, 'legalEntityId', 'branchId', 'orderId', 'version']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId) &&
    isInventoryVersion(value.version)
}

export function isSalesOrderIdRequest(value: unknown): value is SalesOrderIdRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'orderId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId)
}

export function isSalesOrderListRequest(value: unknown): value is SalesOrderListRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'page', 'pageSize', 'customerPartyId', 'status']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'customerPartyId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (v) => typeof v === 'string' &&
      SALES_ORDER_STATUSES.some((candidate) => candidate === v))
}
