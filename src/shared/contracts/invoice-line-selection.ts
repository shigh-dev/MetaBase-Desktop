import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryPositiveInt64, isInventoryScale } from './inventory-validation'
export interface InvoicePriceTarget {
 readonly productId: string
 readonly productVariantId: string | null
 readonly unitId: string
}
export interface InvoiceManualPrice {
 readonly unitPriceScaled: string
 readonly unitPriceScale: number
}
export type InvoicePriceSelectionMode = 'LIST' | 'MANUAL'
export function isInvoicePriceTarget(v:unknown):v is InvoicePriceTarget {
 return isInventoryRecord(v) && hasOnlyInventoryKeys(v,['productId','productVariantId','unitId']) &&
 isInventoryUuid(v.productId) && (v.productVariantId === null || isInventoryUuid(v.productVariantId)) && isInventoryUuid(v.unitId)
}
export function isInvoiceManualPrice(v:unknown):v is InvoiceManualPrice {
 return isInventoryRecord(v) && hasOnlyInventoryKeys(v,['unitPriceScaled','unitPriceScale']) && isInventoryPositiveInt64(v.unitPriceScaled) && isInventoryScale(v.unitPriceScale)
}
