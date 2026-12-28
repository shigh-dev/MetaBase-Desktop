// src/shared/contracts/product-center.ts
import { isCreateProductRequest, isProductListRequest, isMatchingProductStock, isProductStatus, type CreateProductRequest, type CreateProductResult, type ProductListRequest, type ProductRecord } from './products'
import { hasExactInventoryKeys, hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryPage, isInventoryRecord, isInventoryScale, isInventorySignedInt64, isInventoryTimestamp, isInventoryUnsignedInt64, isInventoryUuid, isInventoryVersion, type InventoryBranchScope } from './inventory-validation'
import { isPositiveScaledIntegerString } from './money'
import { parseOpeningQuantity } from './inventory-opening'
import type { InventoryQuantitySummary } from './inventory-overview'
import type { PriceListItemRecord } from './pricing'
import { STOCK_MOVEMENT_TYPES, STOCK_MOVEMENT_SOURCE_TYPES } from './stock-movements'

export const PRODUCT_CENTER_METHODS = {
  LIST: 'products.center.list', DETAIL: 'products.center.detail',
  CREATE: 'products.center.create', HISTORY: 'products.center.history',
  MINIMUM: 'products.center.minimum', PRICES: 'products.center.prices'
} as const

export interface StockMinimum { readonly amount: string; readonly scale: number }
export type StockLevel = 'UNREGISTERED' | 'REVIEW' | 'OUT' | 'LOW' | 'OK'
export function isStockMinimum(value: unknown): value is StockMinimum {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['amount','scale']) &&
    isInventoryUnsignedInt64(value.amount) && value.amount !== '0' && isInventoryScale(value.scale)
}
export function stockLevel(summary: InventoryQuantitySummary, minimum: StockMinimum | null): StockLevel {
  if (summary.state !== 'CURRENT') return summary.state
  const available = BigInt(summary.available)
  if (available <= 0n) return 'OUT'
  if (!minimum) return 'OK'
  const scale = Math.max(summary.scale, minimum.scale)
  return available * 10n ** BigInt(scale - summary.scale) <= BigInt(minimum.amount) * 10n ** BigInt(scale - minimum.scale) ? 'LOW' : 'OK'
}
/** Product override takes precedence; a branch default is a whole-unit threshold. */
export function effectiveStockMinimum(minimum: StockMinimum | null, branchUnits: number | null | undefined): StockMinimum | null {
  if (minimum && isStockMinimum(minimum)) return minimum
  return typeof branchUnits === 'number' && Number.isSafeInteger(branchUnits) && branchUnits > 0
    ? { amount: String(branchUnits), scale: 0 } : null
}
export interface ProductCenterScope extends InventoryBranchScope { readonly warehouseId?: string }
export interface ProductCenterListRequest { readonly query: ProductListRequest; readonly scope: ProductCenterScope | null }
export interface ProductCenterDetailRequest { readonly productId: string; readonly scope: ProductCenterScope | null }
export interface ProductCenterItem { readonly product: ProductRecord; readonly stock: InventoryQuantitySummary | null; readonly level: StockLevel | null }
export interface ProductCenterListResult { readonly items: readonly ProductCenterItem[]; readonly total: number; readonly page: number; readonly pageSize: number; readonly tenantId: string; readonly scope: ProductCenterScope | null }
export interface ProductCenterDetailResult extends ProductCenterItem { readonly scope: ProductCenterScope | null }
function validScope(value: unknown): value is InventoryBranchScope | null {
  return value === null || (isInventoryRecord(value) && hasExactInventoryKeys(value, ['legalEntityId','branchId']) && isInventoryBranchScope(value))
}
function validReadScope(value: unknown): value is ProductCenterScope | null {
  return value === null || (isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId','branchId','warehouseId']) &&
    isInventoryBranchScope(value) && (!Object.hasOwn(value, 'warehouseId') || isInventoryUuid(value.warehouseId)))
}
export function isProductCenterListRequest(value: unknown): value is ProductCenterListRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['query','scope']) && isProductListRequest(value.query) && validReadScope(value.scope)
}
export function isProductCenterDetailRequest(value: unknown): value is ProductCenterDetailRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['productId','scope']) && isInventoryUuid(value.productId) && validReadScope(value.scope)
}
export const MAX_INITIAL_SALE_PRICES = 10
export interface InitialPrice { readonly priceListId: string; readonly priceListVersion: number; readonly unitPriceScaled: string }
export interface ProductCenterCreateRequest {
  readonly requestId: string
  readonly product: CreateProductRequest
  readonly scope: InventoryBranchScope | null
  readonly sale: InitialPrice | null
  readonly additionalSales?: readonly InitialPrice[]
  readonly purchase: InitialPrice | null
  readonly minimum: string | null
}
export interface ProductCenterCreateResult { readonly product: CreateProductResult; readonly sale: PriceListItemRecord | null; readonly purchase: PriceListItemRecord | null; readonly additionalSales?: readonly PriceListItemRecord[] }
function initialPrice(value: unknown): value is InitialPrice | null {
  return value === null || (isInventoryRecord(value) && hasExactInventoryKeys(value, ['priceListId','priceListVersion','unitPriceScaled']) &&
    isInventoryUuid(value.priceListId) && isInventoryVersion(value.priceListVersion) && isPositiveScaledIntegerString(value.unitPriceScaled))
}
function minimumText(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.length <= 48 &&
    Array.from({length: 19}, (_, scale) => scale).some(scale => parseOpeningQuantity(value, scale) !== null))
}
export function isProductCenterCreateRequest(value: unknown): value is ProductCenterCreateRequest {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, ['requestId','product','scope','sale','purchase','minimum', ...(Object.hasOwn(value, 'additionalSales') ? ['additionalSales'] : [])]) ||
    !isInventoryUuid(value.requestId) || value.requestId !== value.requestId.toLowerCase() || !isCreateProductRequest(value.product) || !validScope(value.scope) ||
    !initialPrice(value.sale) || !initialPrice(value.purchase) || !minimumText(value.minimum)) return false
  const extras = Object.hasOwn(value, 'additionalSales') ? value.additionalSales : []
  if (!Array.isArray(extras) || extras.length >= MAX_INITIAL_SALE_PRICES ||
    !extras.every((entry): entry is InitialPrice => entry !== null && initialPrice(entry)) ||
    (extras.length > 0 && value.sale === null)) return false
  const entries = [value.sale, ...extras, value.purchase].filter((entry): entry is InitialPrice => entry !== null)
  if (entries.length && !value.scope) return false
  if (new Set(entries.map(entry => entry.priceListId.toLowerCase())).size !== entries.length) return false
  const opening = value.product.openingStock
  return !opening || ((opening.referencePrice !== true || value.purchase !== null) && value.scope !== null && opening.legalEntityId === value.scope.legalEntityId && opening.branchId === value.scope.branchId)
}
export interface ProductCenterMinimumRequest { readonly productId: string; readonly version: number; readonly minimum: string | null }
export function isProductCenterMinimumRequest(value: unknown): value is ProductCenterMinimumRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['productId','version','minimum']) &&
    isInventoryUuid(value.productId) && isInventoryVersion(value.version) && minimumText(value.minimum)
}
export interface ProductCenterHistoryRequest extends InventoryBranchScope { readonly productId: string; readonly warehouseId?: string; readonly page: number; readonly pageSize: number }
export interface ProductCenterHistoryItem {
  readonly id: string; readonly warehouseId: string; readonly warehouseName: string; readonly movementType: string; readonly sourceType: string
  readonly sourceDocumentId: string; readonly quantity: string; readonly scale: number; readonly effectiveAt: string; readonly occurredAt: string
}
export interface ProductCenterHistoryResult { readonly items: readonly ProductCenterHistoryItem[]; readonly total: number; readonly page: number; readonly pageSize: number; readonly tenantId: string; readonly productId: string; readonly scope: ProductCenterScope }
export function isProductCenterHistoryRequest(value: unknown): value is ProductCenterHistoryRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId','branchId','productId','warehouseId','page','pageSize']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.productId) && isInventoryPage(value) &&
    (!Object.hasOwn(value, 'warehouseId') || isInventoryUuid(value.warehouseId))
}

/** Verify IPC responses against the exact session, query and scope before rendering. */
export function isCenterProductRecord(value: unknown, tenantId: string): value is ProductRecord {
  return isInventoryRecord(value) && isInventoryUuid(value.id) && value.tenantId === tenantId &&
    typeof value.code === 'string' && value.code.length > 0 && typeof value.name === 'string' && value.name.length > 0 &&
    isProductStatus(value.status) && isInventoryVersion(value.version) && typeof value.isSystemProtected === 'boolean' &&
    (value.minimumStock === null || isStockMinimum(value.minimumStock))
}
function sameScope(value: unknown, scope: ProductCenterScope | null): boolean {
  return validReadScope(value) && (scope === null ? value === null : value !== null &&
    value.legalEntityId === scope.legalEntityId && value.branchId === scope.branchId && value.warehouseId === scope.warehouseId)
}
function matchingItem(value: unknown, tenantId: string, scope: ProductCenterScope | null): value is ProductCenterItem {
  if (!isInventoryRecord(value) || !isCenterProductRecord(value.product, tenantId)) return false
  if (scope === null) return value.stock === null && value.level === null
  const query = { legalEntityId: scope.legalEntityId, branchId: scope.branchId, productIds: [value.product.id] }
  const stock = { tenantId, legalEntityId: scope.legalEntityId, branchId: scope.branchId, items: [{ productId: value.product.id, summary: value.stock }] }
  if (!isMatchingProductStock(stock, query, tenantId)) return false
  const summary = stock.items[0].summary
  if (summary.state !== 'CURRENT') return value.level === summary.state
  if (BigInt(summary.available) === 0n) return value.level === 'OUT'
  return value.product.minimumStock
    ? value.level === stockLevel(summary, value.product.minimumStock)
    : value.level === 'LOW' || value.level === 'OK'
}
function validPage(value: Record<string, unknown>, query: { page: number; pageSize: number }): value is Record<string, unknown> & { items: unknown[]; total: number } {
  return value.page === query.page && value.pageSize === query.pageSize && typeof value.total === 'number' &&
    Number.isSafeInteger(value.total) && value.total >= 0 && Array.isArray(value.items) &&
    value.items.length === Math.min(query.pageSize, Math.max(0, value.total - (query.page - 1) * query.pageSize))
}
export function isMatchingProductCenterList(value: unknown, request: ProductCenterListRequest, tenantId: string): value is ProductCenterListResult {
  if (!isInventoryRecord(value) || value.tenantId !== tenantId || !sameScope(value.scope, request.scope) || !validPage(value, request.query)) return false
  const ids = new Set<string>()
  for (const item of value.items) {
    if (!matchingItem(item, tenantId, request.scope) || ids.has(item.product.id)) return false
    ids.add(item.product.id)
  }
  return true
}
export function isMatchingProductCenterDetail(value: unknown, request: ProductCenterDetailRequest, tenantId: string): value is ProductCenterDetailResult {
  return isInventoryRecord(value) && sameScope(value.scope, request.scope) && matchingItem(value, tenantId, request.scope) &&
    value.product.id === request.productId
}
export function isMatchingProductCenterHistory(value: unknown, request: ProductCenterHistoryRequest, tenantId: string): value is ProductCenterHistoryResult {
  const scope = { legalEntityId: request.legalEntityId, branchId: request.branchId, ...(request.warehouseId ? { warehouseId: request.warehouseId } : {}) }
  if (!isInventoryRecord(value) || value.tenantId !== tenantId || value.productId !== request.productId ||
    !sameScope(value.scope, scope) || !validPage(value, request)) return false
  const ids = new Set<string>()
  for (const row of value.items) {
    if (!isInventoryRecord(row) || !isInventoryUuid(row.id) || ids.has(row.id) || !isInventoryUuid(row.warehouseId) ||
      (request.warehouseId !== undefined && row.warehouseId !== request.warehouseId) || typeof row.warehouseName !== 'string' ||
      !STOCK_MOVEMENT_TYPES.some(type => type === row.movementType) || !STOCK_MOVEMENT_SOURCE_TYPES.some(type => type === row.sourceType) ||
      typeof row.sourceDocumentId !== 'string' || !isInventorySignedInt64(row.quantity) || row.quantity === '0' ||
      !isInventoryScale(row.scale) || !isInventoryTimestamp(row.effectiveAt) || !isInventoryTimestamp(row.occurredAt)) return false
    ids.add(row.id)
  }
  return true
}
export function isMatchingProductCenterCreate(value: unknown, request: ProductCenterCreateRequest, tenantId: string): value is ProductCenterCreateResult {
  if (!isInventoryRecord(value) || !isInventoryRecord(value.product) || !isCenterProductRecord(value.product, tenantId) || value.product.id !== request.requestId) return false
  const opening = value.product.openingStock
  if (request.product.openingStock ? !(isInventoryRecord(opening) && isInventoryUuid(opening.countId) &&
    (opening.status === 'POSTED' || opening.status === 'IN_PROGRESS')) : opening !== null) return false
  const checkPrice = (row: unknown, input: InitialPrice | null) => input === null ? row === null :
    isInventoryRecord(row) && row.tenantId === tenantId && row.productId === request.requestId && row.productVariantId === null &&
    row.priceListId === input.priceListId && row.unitPriceScaled === input.unitPriceScaled && isInventoryUuid(row.id) &&
    typeof row.currencyCode === 'string' && isInventoryVersion(row.version) && row.status === 'ACTIVE'
  const extras = request.additionalSales ?? []
  const returned = value.additionalSales ?? []
  return checkPrice(value.sale, request.sale) && checkPrice(value.purchase, request.purchase) &&
    Array.isArray(returned) && returned.length === extras.length &&
    extras.every((entry, index) => checkPrice(returned[index], entry))
}
