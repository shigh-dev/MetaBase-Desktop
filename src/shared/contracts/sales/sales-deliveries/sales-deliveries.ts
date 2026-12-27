// src/shared/contracts/sales/sales-deliveries/sales-deliveries.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryCode,
  isInventoryEventKey, isInventoryPage,
  isInventoryPositiveInt64, isInventoryRecord,
  isInventoryUuid, isInventoryText, isInventoryScale, isInventoryVersion, isInventoryInteger } from '../../inventory-validation'

export const SALES_DELIVERY_METHODS = {
  LIST: 'sales.deliveries.list', GET: 'sales.deliveries.get',
  CREATE_DRAFT: 'sales.deliveries.create-draft', SOURCES: 'sales.deliveries.sources'
} as const

export interface SalesDeliveryLineDraft {
  readonly salesOrderLineId: string
  readonly requestedQuantityScaled: string
}

export interface CreateSalesDeliveryDraftRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly orderVersion?: number
  readonly warehouseId: string
  readonly deliveryCode?: string
  readonly idempotencyKey: string
  readonly deliveryMethod: 'CUSTOMER_PICKUP' | 'OWN_DELIVERY' | 'THIRD_PARTY_CARRIER' | 'COURIER'
  readonly lines: readonly SalesDeliveryLineDraft[]
}

export interface SalesDeliveryIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly deliveryId: string
}

export interface SalesDeliveryListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly orderId?: string
}

export interface SalesDeliverySummary {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly salesOrderId: string | null
  readonly deliveryCode: string
  readonly status: string
  readonly expectedLineCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface SalesDeliveryLineRecord {
  readonly id: string
  readonly salesOrderLineId: string | null
  readonly lineKey: string
  readonly lineNumber: number
  readonly status: string
  readonly productId: string
  readonly productVariantId: string
  readonly productName?: string
  readonly unitName?: string
  readonly unitId: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly requestedQuantityScaled: string
  readonly requestedBaseQuantityScaled: string
  readonly postedQuantityScaled: string
  readonly version: number
}

export interface SalesDeliveryRecord extends SalesDeliverySummary {
  readonly customerPartyId: string
  readonly customerName?: string
  readonly deliveryMethod: string
  readonly lines: readonly SalesDeliveryLineRecord[]
}

export interface SalesDeliveryListResult {
  readonly items: readonly SalesDeliverySummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isCreateSalesDeliveryDraftRequest(value: unknown):
  value is CreateSalesDeliveryDraftRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'orderId', 'orderVersion', 'warehouseId', 'deliveryCode',
    'idempotencyKey', 'deliveryMethod', 'lines'
  ]) || !isInventoryBranchScope(value) || !isInventoryUuid(value.orderId) ||
    (value.orderVersion !== undefined && !isInventoryVersion(value.orderVersion)) || !isInventoryUuid(value.warehouseId) ||
    (value.deliveryCode !== undefined && !isInventoryCode(value.deliveryCode)) ||
    !isInventoryEventKey(value.idempotencyKey) ||
    !['CUSTOMER_PICKUP', 'OWN_DELIVERY', 'THIRD_PARTY_CARRIER', 'COURIER']
      .includes(String(value.deliveryMethod)) || !Array.isArray(value.lines) ||
    value.lines.length < 1 || value.lines.length > 100) return false
  const seen = new Set<string>()
  return value.lines.every((line: unknown) => {
    if (!isInventoryRecord(line) || !hasOnlyInventoryKeys(line,
      ['salesOrderLineId', 'requestedQuantityScaled']) ||
      !isInventoryUuid(line.salesOrderLineId) ||
      !isInventoryPositiveInt64(line.requestedQuantityScaled) ||
      seen.has(line.salesOrderLineId)) return false
    seen.add(line.salesOrderLineId)
    return true
  })
}

export function isSalesDeliveryIdRequest(value: unknown): value is SalesDeliveryIdRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'deliveryId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.deliveryId)
}

export function isSalesDeliveryListRequest(value: unknown): value is SalesDeliveryListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'page', 'pageSize', 'orderId']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) &&
    (value.orderId === undefined || isInventoryUuid(value.orderId))
}

export interface SalesDeliverySourceRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly search: string
}
export interface SalesDeliverySourceLine {
  readonly id: string
  readonly warehouseId?: string
  readonly warehouseName?: string
  readonly productName: string
  readonly unitName: string
  readonly quantityScaled: string
  readonly quantityScale: number
}
export interface SalesDeliverySourceOption {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly warehouseName: string
  readonly orderCode: string
  readonly customerName: string
  readonly version: number
  readonly lines: readonly SalesDeliverySourceLine[]
}
export interface SalesDeliverySourceResult {
  readonly items: readonly SalesDeliverySourceOption[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}
export function isSalesDeliverySourceRequest(value: unknown): value is SalesDeliverySourceRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'page', 'pageSize', 'search']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) && value.pageSize <= 25 && isInventoryText(value.search, 120)
}
export function isSalesDeliverySourceResult(value: unknown, request: SalesDeliverySourceRequest): value is SalesDeliverySourceResult {
  if (!isInventoryRecord(value) || !Array.isArray(value.items) || value.items.length > request.pageSize ||
    value.page !== request.page || value.pageSize !== request.pageSize || !isInventoryInteger(value.total, 0, Number.MAX_SAFE_INTEGER) ||
    value.totalPages !== Math.ceil(value.total / request.pageSize) || value.items.length > value.total) return false
  const seen = new Set<string>()
  return value.items.every((row: unknown) => {
    if (!isInventoryRecord(row) || !isInventoryUuid(row.id) || seen.has(row.id) || row.legalEntityId !== request.legalEntityId ||
      row.branchId !== request.branchId || !isInventoryUuid(row.warehouseId) || !isInventoryVersion(row.version) ||
      !isInventoryText(row.orderCode, 64, true) || !isInventoryText(row.customerName, 512, true) ||
      !isInventoryText(row.warehouseName, 512, true) || !Array.isArray(row.lines) || row.lines.length < 1 || row.lines.length > 100) return false
    seen.add(row.id)
    const lineIds = new Set<string>()
    return row.lines.every((line: unknown) => {
      if (!isInventoryRecord(line) || !isInventoryUuid(line.id) || lineIds.has(line.id) ||
        (line.warehouseId!==undefined&&!isInventoryUuid(line.warehouseId))||(line.warehouseName!==undefined&&!isInventoryText(line.warehouseName,512,true))||
        !isInventoryText(line.productName, 512, true) || !isInventoryText(line.unitName, 512, true) ||
        !isInventoryPositiveInt64(line.quantityScaled) || !isInventoryScale(line.quantityScale)) return false
      lineIds.add(line.id)
      return true
    })
  })
}
