// src\shared\contracts\sales\sales-deliveries\sales-deliveries.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryCode,
  isInventoryEventKey, isInventoryPage,
  isInventoryPositiveInt64, isInventoryRecord,
  isInventoryUuid } from '../../inventory-validation'

export const SALES_DELIVERY_METHODS = {
  LIST: 'sales.deliveries.list', GET: 'sales.deliveries.get',
  CREATE_DRAFT: 'sales.deliveries.create-draft'
} as const

export interface SalesDeliveryLineDraft {
  readonly salesOrderLineId: string
  readonly requestedQuantityScaled: string
}

export interface CreateSalesDeliveryDraftRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly warehouseId: string
  readonly deliveryCode: string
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
    'legalEntityId', 'branchId', 'orderId', 'warehouseId', 'deliveryCode',
    'idempotencyKey', 'deliveryMethod', 'lines'
  ]) || !isInventoryBranchScope(value) || !isInventoryUuid(value.orderId) ||
    !isInventoryUuid(value.warehouseId) || !isInventoryCode(value.deliveryCode) ||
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
