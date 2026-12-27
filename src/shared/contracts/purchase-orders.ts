// src/shared/contracts/purchase-orders.ts
import {
  convertInventoryQuantityExact, hasOnlyInventoryKeys,
  isInventoryEventKey,
  isInventoryOptional, isInventoryPage, isInventoryPositiveInt64,
  isInventoryRecord, isInventoryScale, isInventoryText,
  isInventoryTimestamp, isInventoryUuid, isInventoryVersion,
  isPurchaseBranchScope, isPurchaseCurrency, isPurchaseNonnegativeInt64,
  isPurchaseOptionalNote
} from './purchasing-validation'
import type { InvoicePriceSelectionMode } from './invoice-line-selection'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASE_ORDER_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED',
  'RECEIVED', 'REJECTED', 'CANCELLED', 'CLOSED'
] as const
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number]

export const PURCHASE_ORDER_METHODS = {
  LIST: 'purchasing.orders.list',
  GET: 'purchasing.orders.get',
  CREATE: 'purchasing.orders.create',
  REPLACE_DRAFT: 'purchasing.orders.replace-draft',
  OPTIONS: 'purchasing.orders.options',
  UNITS: 'purchasing.orders.units',
  QUOTE: 'purchasing.orders.quote'
} as const

export interface PurchaseOrderLineDraft {
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string | null
  readonly unitId: string
  readonly currencyCode: PurchaseCurrency
  readonly orderedQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly warehouseId?: string
  readonly priceListId?: string | null
  readonly priceSelectionMode?: InvoicePriceSelectionMode
}

export interface PurchaseOrderDraftFields {
  readonly supplierPartyId: string
  readonly receivingWarehouseId?: string | null
  readonly orderDate?: string
  readonly expectedDeliveryAt?: string | null
  readonly description?: string | null
  readonly allowPartialDelivery?: boolean
  readonly lines: readonly PurchaseOrderLineDraft[]
}

export interface CreatePurchaseOrderRequest extends PurchaseOrderDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly idempotencyKey: string
}

export interface ReplaceDraftPurchaseOrderRequest extends PurchaseOrderDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly version: number
}

export interface PurchaseOrderListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly supplierPartyId?: string
  readonly status?: PurchaseOrderStatus
  readonly search?: string
}

export interface PurchaseOrderIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
}

export interface PurchaseOrderLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly status: string
  readonly productId: string
  readonly productVariantId: string
  readonly productNameSnapshot: string
  readonly productCodeSnapshot?: string | null
  readonly variantNameSnapshot?: string | null
  readonly unitNameSnapshot?: string | null
  readonly unitCodeSnapshot?: string | null
  readonly receivedQuantityScaled?: string
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly currencyCode: PurchaseCurrency
  readonly orderedQuantityScaled: string
  readonly orderedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly warehouseId?: string | null
  readonly warehouseName?: string | null
  readonly priceListId?: string | null
  readonly priceSelectionMode?: InvoicePriceSelectionMode | null
  readonly priceListItemIdSnapshot?: string | null
  readonly subtotalMinor: string | null
  readonly lineTotalMinor: string | null
  readonly version: number
}

export interface PurchaseOrderSummary {
  readonly id: string
  readonly orderCode: string
  readonly supplierName?: string
  readonly warehouseName?: string | null
  readonly legalEntityId: string
  readonly branchId: string
  readonly supplierPartyId: string
  readonly receivingWarehouseId: string | null
  readonly status: PurchaseOrderStatus
  readonly orderDate: string
  readonly expectedDeliveryAt: string | null
  readonly expectedLineCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PurchaseOrderRecord extends PurchaseOrderSummary {
  readonly description: string | null
  readonly allowPartialDelivery: boolean
  readonly requireApproval: boolean
  readonly canConfirmLocal?: boolean
  readonly currencyMinorUnits?: Readonly<Partial<Record<PurchaseCurrency, number>>>
  readonly currencyTotalsSnapshot: readonly {
    readonly currencyCode: PurchaseCurrency
    readonly subtotalMinor: string
    readonly totalMinor: string
  }[]
  readonly lines: readonly PurchaseOrderLineRecord[]
}

export interface PurchaseOrderListResult {
  readonly items: readonly PurchaseOrderSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

const lineKeys = [
  'lineKey', 'productId', 'productVariantId', 'unitId', 'currencyCode',
  'orderedQuantityScaled', 'quantityScale', 'baseQuantityScale',
  'conversionNumerator', 'conversionDenominator', 'unitPriceScaled', 'unitPriceScale', 'warehouseId', 'priceListId', 'priceSelectionMode'
] as const

const headerKeys = [
  'supplierPartyId', 'receivingWarehouseId', 'orderDate',
  'expectedDeliveryAt', 'description', 'allowPartialDelivery', 'lines'
] as const

export function isPurchaseOrderLineDraft(input: unknown): input is PurchaseOrderLineDraft {
  if (!isInventoryRecord(input) || !hasOnlyInventoryKeys(input, lineKeys) ||
    !isInventoryEventKey(input.lineKey) || !isInventoryUuid(input.productId) ||
    !(input.productVariantId === null || isInventoryUuid(input.productVariantId)) || !isInventoryUuid(input.unitId) ||
    !isPurchaseCurrency(input.currencyCode) ||
    !isInventoryPositiveInt64(input.orderedQuantityScaled) ||
    !isInventoryScale(input.quantityScale) || !isInventoryScale(input.baseQuantityScale) ||
    !isInventoryPositiveInt64(input.conversionNumerator) ||
    !isInventoryPositiveInt64(input.conversionDenominator) ||
    !isPurchaseNonnegativeInt64(input.unitPriceScaled) ||
    !isInventoryScale(input.unitPriceScale) ||
    !isInventoryOptional(input,'warehouseId',isInventoryUuid) ||
    !isInventoryOptional(input,'priceListId',v=>v===null||isInventoryUuid(v)) ||
    !isInventoryOptional(input,'priceSelectionMode',v=>v==='LIST'||v==='MANUAL') ||
    (input.priceSelectionMode==='LIST' && !isInventoryUuid(input.priceListId)) ||
    (input.priceSelectionMode!=='LIST' && input.priceListId!=null)) return false
  const base = convertInventoryQuantityExact({
    quantityScaled: input.orderedQuantityScaled,
    quantityScale: input.quantityScale, baseQuantityScale: input.baseQuantityScale,
    numerator: input.conversionNumerator, denominator: input.conversionDenominator
  })
  return base !== null && BigInt(base) > 0n
}

export function isPurchaseOrderDraftFields(input: unknown): input is PurchaseOrderDraftFields {
  if (!isInventoryRecord(input) ||
    !isInventoryUuid(input.supplierPartyId) ||
    !isInventoryOptional(input, 'receivingWarehouseId', (v) => v === null || isInventoryUuid(v)) ||
    !isInventoryOptional(input, 'orderDate', isInventoryTimestamp) ||
    !isInventoryOptional(input, 'expectedDeliveryAt', (v) => v === null || isInventoryTimestamp(v)) ||
    !isInventoryOptional(input, 'description', (v) => isPurchaseOptionalNote(v, 1000)) ||
    !isInventoryOptional(input, 'allowPartialDelivery', (v) => typeof v === 'boolean') ||
    !Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100 ||
    !input.lines.every(isPurchaseOrderLineDraft)) return false
  const keys = new Set(input.lines.map((line: PurchaseOrderLineDraft) => line.lineKey))
  return keys.size === input.lines.length &&
    new Set(input.lines.map((line: PurchaseOrderLineDraft) => line.currencyCode)).size <= 2
}

export function isCreatePurchaseOrderRequest(input: unknown): input is CreatePurchaseOrderRequest {
  return isPurchaseOrderDraftFields(input) && isInventoryRecord(input) &&
    isPurchaseBranchScope(input) &&
    hasOnlyInventoryKeys(input, [...headerKeys, 'legalEntityId', 'branchId', 'idempotencyKey']) &&
    isInventoryEventKey(input.idempotencyKey)
}

export function isReplaceDraftPurchaseOrderRequest(input: unknown): input is ReplaceDraftPurchaseOrderRequest {
  return isPurchaseOrderDraftFields(input) && isInventoryRecord(input) &&
    isPurchaseBranchScope(input) &&
    hasOnlyInventoryKeys(input, [...headerKeys, 'legalEntityId', 'branchId', 'orderId', 'version']) &&
    isInventoryUuid(input.orderId) && isInventoryVersion(input.version)
}

export function isPurchaseOrderListRequest(input: unknown): input is PurchaseOrderListRequest {
  if (!isInventoryRecord(input)) return false
  const row: Record<string, unknown> = input
  return hasOnlyInventoryKeys(row, ['legalEntityId', 'branchId', 'page', 'pageSize', 'supplierPartyId', 'status', 'search']) &&
    isInventoryOptional(row, 'search', v => isInventoryText(v, 120)) &&
    isInventoryOptional(row, 'supplierPartyId', isInventoryUuid) &&
    isInventoryOptional(row, 'status', (v) => typeof v === 'string' &&
      PURCHASE_ORDER_STATUSES.some((status) => status === v)) &&
    isPurchaseBranchScope(row) && isInventoryPage(row)
}

export function isPurchaseOrderIdRequest(input: unknown): input is PurchaseOrderIdRequest {
  if (!isInventoryRecord(input)) return false
  const row: Record<string, unknown> = input
  return hasOnlyInventoryKeys(row, ['legalEntityId', 'branchId', 'orderId']) &&
    isInventoryUuid(row.orderId) && isPurchaseBranchScope(row)
}
