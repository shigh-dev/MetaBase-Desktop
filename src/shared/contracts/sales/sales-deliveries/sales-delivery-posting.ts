// src/shared/contracts/sales/sales-deliveries/sales-delivery-posting.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope,
  isInventoryRecord, isInventoryUuid, isInventoryVersion } from '../../inventory-validation'

export const SALES_DELIVERY_POSTING_METHODS = {
  POST: 'sales.deliveries.post'
} as const

export interface PostSalesDeliveryRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly deliveryId: string
  readonly version: number
  readonly confirmed?: true
}

export interface PostSalesDeliveryResult {
  readonly deliveryId: string
  readonly status: 'POSTED'
  readonly version: number
  readonly stockMovementIds: readonly string[]
}

export function isPostSalesDeliveryRequest(value: unknown):
  value is PostSalesDeliveryRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'deliveryId', 'version', 'confirmed'
  ]) && isInventoryBranchScope(value) && isInventoryUuid(value.deliveryId) &&
    isInventoryVersion(value.version) && (value.confirmed === undefined || value.confirmed === true)
}
