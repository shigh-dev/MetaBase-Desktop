// src/shared/contracts/products.ts

import { isOpeningFx, type OpeningFx } from './inventory-opening-fx'
import { findPresetUnit } from './product-presets'
import type { PresetUnitCode } from './product-presets'
import { parseOpeningQuantity, isOpeningCost } from './inventory-opening'
import { isInventoryWarehouseScope, isInventoryUuid } from './inventory-validation'
import type { InventoryWarehouseScope } from './inventory-validation'
import { normalizeMoneyDigits } from './money-input'

export const PRODUCT_METHODS = {
  LIST: 'products.list',
  GET: 'products.get',
  CREATE: 'products.create',
  UPDATE: 'products.update',
  DELETE: 'products.delete',
  DELETE_PREVIEW: 'products.delete-preview',
  STOCK: 'products.stock',

  VARIANTS_LIST: 'products.variants.list',
  VARIANTS_CREATE: 'products.variants.create',
  VARIANTS_UPDATE: 'products.variants.update',
  VARIANTS_STATUS: 'products.variants.status',

  BARCODES_LIST: 'products.barcodes.list',
  BARCODES_CREATE: 'products.barcodes.create',
  BARCODES_UPDATE: 'products.barcodes.update',
  BARCODES_STATUS: 'products.barcodes.status',

  ATTRIBUTES_LIST: 'products.attributes.list',
  ATTRIBUTES_CREATE: 'products.attributes.create',
  ATTRIBUTES_UPDATE: 'products.attributes.update',
  ATTRIBUTES_STATUS: 'products.attributes.status',

  ATTRIBUTE_VALUES_LIST: 'products.attribute-values.list',
  ATTRIBUTE_VALUES_SAVE: 'products.attribute-values.save',
  ATTRIBUTE_VALUES_ARCHIVE: 'products.attribute-values.archive',

  UNITS_LIST: 'products.units.list',
  UNITS_CREATE: 'products.units.create',
  UNITS_UPDATE: 'products.units.update',
  UNITS_STATUS: 'products.units.status',

  CONVERSIONS_LIST: 'products.conversions.list',
  CONVERSIONS_CREATE: 'products.conversions.create',
  CONVERSIONS_UPDATE: 'products.conversions.update',
  CONVERSIONS_STATUS: 'products.conversions.status',

  MEDIA_LIST: 'products.media.list',
  MEDIA_IMPORT: 'products.media.import',
  MEDIA_UPDATE: 'products.media.update',
  MEDIA_ARCHIVE: 'products.media.archive',
  MEDIA_READ: 'products.media.read'
} as const

export type ProductKind =
  | 'STOCK_ITEM'
  | 'NON_STOCK_ITEM'
  | 'SERVICE'
  | 'DIGITAL'

export type ProductStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISCONTINUED'
  | 'ARCHIVED'

export type ProductLocale = 'fa-AF' | 'ps-AF' | 'en-US'

export interface ProductIdRequest {
  productId: string
}

export interface ProductListRequest {
  page: number
  pageSize: number
  search?: string
  status?: ProductStatus | 'ALL' | 'VISIBLE'
  kind?: ProductKind | 'ALL'
  categoryId?: string | null
  brandId?: string | null
}

export interface ProductReference {
  id: string
  code: string
  name: string
}

export interface ProductUnitReference extends ProductReference {
  symbol: string | null
  ownerKey: string
  allowsFractionalQuantity: boolean
}

export interface ProductValues {
  code: string
  name: string
  shortName: string | null
  description: string | null
  internalNotes: string | null

  kind: ProductKind
  categoryId: string | null
  brandId: string | null
  baseUnitId: string | null

  hasVariants: boolean
  isSellable: boolean
  isPurchasable: boolean
  isReturnable: boolean

  trackInventory: boolean
  trackLots: boolean
  trackSerialNumbers: boolean
  requiresExpiryDate: boolean
  allowFractionalQuantity: boolean

  isFeatured: boolean

  manufacturerName: string | null
  manufacturerProductCode: string | null
  modelName: string | null
  countryOfOriginCode: string | null

  defaultLocale: ProductLocale
  searchKeywords: string | null
  tags: string[]

  sortOrder: number
}

export interface ProductBasicValues {
  name: string
  categoryId: string | null
  description: string | null
  modelName: string | null
}

export interface CreateProductRequest extends ProductBasicValues {
  presetUnitCode?: PresetUnitCode
  baseUnitId?: string
  defaultLocale: ProductLocale
  openingStock?: ProductOpeningStockRequest
}

export interface ProductOpeningStockRequest extends InventoryWarehouseScope {
  quantity: string
  unitCostMinor: string
  costCurrencyCode: string
  fx?: OpeningFx
  confirmed: true
}

export interface ProductOpeningStockResult {
  countId: string
  status: 'POSTED' | 'IN_PROGRESS'
}

export interface CreateProductResult extends ProductRecord {
  openingStock: ProductOpeningStockResult | null
}

export function isZeroProductOpeningQuantity(value: string): boolean {
  return value.length <= 48 && /^(?:0(?:[.٫]0+)?|)$/.test(normalizeMoneyDigits(value.trim()))
}

export function isProductOpeningStockRequest(value: unknown, unitCode: PresetUnitCode | number): value is ProductOpeningStockRequest {
  const preset = typeof unitCode === "number" ? undefined : findPresetUnit(unitCode)
  const scale = typeof unitCode === "number" ? unitCode : preset ? (preset.fractional ? 6 : 0) : -1
  return Number.isInteger(scale) && scale >= 0 && scale <= 6 && isProductObject(value) &&
    hasProductKeys(value, ['legalEntityId', 'branchId', 'warehouseId', 'quantity', 'unitCostMinor', 'costCurrencyCode', 'confirmed', ...(Object.hasOwn(value, 'fx') ? ['fx'] : [])]) &&
    (!Object.hasOwn(value, 'fx') || isOpeningFx(value.fx)) &&
    isInventoryWarehouseScope(value) && value.confirmed === true && isOpeningCost(value.unitCostMinor, value.costCurrencyCode) &&
    typeof value.quantity === 'string' && parseOpeningQuantity(value.quantity, scale) !== null
}

export function isProductOpeningStockResult(value: unknown): value is ProductOpeningStockResult {
  return isProductObject(value) && hasProductKeys(value, ['countId', 'status']) &&
    isInventoryUuid(value.countId) && (value.status === 'POSTED' || value.status === 'IN_PROGRESS')
}

export interface UpdateProductRequest extends ProductBasicValues {
  productId: string
  version: number
}

export interface ChangeProductStatusRequest {
  productId: string
  version: number
  status: ProductStatus
}

export interface ProductRecord {
  id: string
  tenantId: string

  code: string
  name: string
  normalizedName: string
  shortName: string | null
  description: string | null
  internalNotes: string | null

  kind: ProductKind
  status: ProductStatus

  categoryId: string | null
  brandId: string | null
  baseUnitId: string | null

  category: ProductReference | null
  brand: ProductReference | null
  baseUnit: ProductUnitReference | null

  hasVariants: boolean
  isSellable: boolean
  isPurchasable: boolean
  isReturnable: boolean

  trackInventory: boolean
  trackLots: boolean
  trackSerialNumbers: boolean
  requiresExpiryDate: boolean
  allowFractionalQuantity: boolean

  isFeatured: boolean
  isSystemProtected: boolean

  manufacturerName: string | null
  manufacturerProductCode: string | null
  modelName: string | null
  countryOfOriginCode: string | null

  defaultLocale: string
  searchKeywords: string | null
  tags: string[]

  sortOrder: number
  version: number
  /** Null means no product-specific minimum is configured. */
  minimumStock?: { readonly amount: string; readonly scale: number } | null

  variantCount: number
  barcodeCount: number
  mediaCount: number

  activatedAt: string | null
  suspendedAt: string | null
  discontinuedAt: string | null
  archivedAt: string | null

  createdAt: string
  updatedAt: string
}

export interface ProductListResult {
  items: ProductRecord[]
  total: number
  page: number
  pageSize: number
}

export const PRODUCT_KINDS: readonly ProductKind[] = [
  'STOCK_ITEM',
  'NON_STOCK_ITEM',
  'SERVICE',
  'DIGITAL'
]

export const PRODUCT_STATUSES: readonly ProductStatus[] = [
  'DRAFT',
  'ACTIVE',
  'SUSPENDED',
  'DISCONTINUED',
  'ARCHIVED'
]

export const PRODUCT_LOCALES: readonly ProductLocale[] = [
  'fa-AF',
  'ps-AF',
  'en-US'
]

export const PRODUCT_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const PRODUCT_CODE_PATTERN =
  /^[A-Z][A-Z0-9_-]{1,39}$/

export function isProductObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

export function hasProductKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean {
  const keys = Object.keys(value)

  return (
    required.every((key) =>
      Object.prototype.hasOwnProperty.call(value, key)
    ) &&
    keys.every(
      (key) =>
        required.includes(key) ||
        optional.includes(key)
    )
  )
}

export function isProductId(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    PRODUCT_UUID_PATTERN.test(value)
  )
}

export function isProductVersion(
  value: unknown
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 2_147_483_647
  )
}

export function isProductInteger(
  value: unknown,
  min: number,
  max: number
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  )
}

export function isProductText(
  value: unknown,
  min: number,
  max: number
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    value.trim().length >= min &&
    value.trim().length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}

export function isProductNullableText(
  value: unknown,
  max: number
): value is string | null {
  return value === null || isProductText(value, 1, max)
}

export function isProductMultilineText(
  value: unknown,
  max: number
): value is string | null {
  return (
    value === null ||
    (
      typeof value === 'string' &&
      value.length <= max &&
      value.trim().length > 0 &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    )
  )
}

export function isProductNullableId(
  value: unknown
): value is string | null {
  return value === null || isProductId(value)
}

export function isProductCode(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    PRODUCT_CODE_PATTERN.test(value)
  )
}

export function isProductKind(
  value: unknown
): value is ProductKind {
  return PRODUCT_KINDS.includes(value as ProductKind)
}

export function isProductStatus(
  value: unknown
): value is ProductStatus {
  return PRODUCT_STATUSES.includes(value as ProductStatus)
}

export function normalizeProductName(
  value: string
): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('en-US')
}

export function normalizeProductCode(
  value: string
): string {
  return value.trim().toUpperCase()
}

export function isProductIdRequest(
  value: unknown
): value is ProductIdRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(value, ['productId']) &&
    isProductId(value.productId)
  )
}

export function isProductListRequest(
  value: unknown
): value is ProductListRequest {
  if (
    !isProductObject(value) ||
    !hasProductKeys(
      value,
      ['page', 'pageSize'],
      ['search', 'status', 'kind', 'categoryId', 'brandId']
    )
  ) {
    return false
  }

  return (
    isProductInteger(value.page, 1, 1_000_000) &&
    isProductInteger(value.pageSize, 1, 100) &&
    (
      value.search === undefined ||
      (
        typeof value.search === 'string' &&
        value.search.length <= 100 &&
        !/[\u0000-\u001f\u007f]/.test(value.search)
      )
    ) &&
    (
      value.status === undefined ||
      value.status === 'ALL' || value.status === 'VISIBLE' ||
      isProductStatus(value.status)
    ) &&
    (
      value.kind === undefined ||
      value.kind === 'ALL' ||
      isProductKind(value.kind)
    ) &&
    (
      value.categoryId === undefined ||
      isProductNullableId(value.categoryId)
    ) &&
    (
      value.brandId === undefined ||
      isProductNullableId(value.brandId)
    )
  )
}

export function isProductValues(
  value: Record<string, unknown>
): boolean {
  const booleans = [
    'hasVariants',
    'isSellable',
    'isPurchasable',
    'isReturnable',
    'trackInventory',
    'trackLots',
    'trackSerialNumbers',
    'requiresExpiryDate',
    'allowFractionalQuantity',
    'isFeatured'
  ]

  if (
    !isProductCode(value.code) ||
    !isProductText(value.name, 2, 160) ||
    !isProductKind(value.kind) ||
    !isProductNullableId(value.categoryId) ||
    !isProductNullableId(value.brandId) ||
    !isProductNullableId(value.baseUnitId) ||
    !isProductNullableText(value.shortName, 120) ||
    !isProductMultilineText(value.description, 4000) ||
    !isProductMultilineText(value.internalNotes, 4000) ||
    !isProductNullableText(value.manufacturerName, 160) ||
    !isProductNullableText(value.manufacturerProductCode, 120) ||
    !isProductNullableText(value.modelName, 160) ||
    !isProductNullableText(value.countryOfOriginCode, 2) ||
    !isProductNullableText(value.searchKeywords, 1000) ||
    !isProductInteger(value.sortOrder, -100_000, 100_000) ||
    !PRODUCT_LOCALES.includes(value.defaultLocale as ProductLocale) ||
    booleans.some((key) => typeof value[key] !== 'boolean')
  ) {
    return false
  }

  if (
    value.countryOfOriginCode !== null &&
    !/^[A-Z]{2}$/.test(value.countryOfOriginCode as string)
  ) {
    return false
  }

  if (
    !Array.isArray(value.tags) ||
    value.tags.length > 20 ||
    value.tags.some(
      (tag: unknown) => !isProductText(tag, 1, 40)
    ) ||
    new Set(
      (value.tags as string[]).map(normalizeProductName)
    ).size !== value.tags.length
  ) {
    return false
  }

  if (
    value.kind !== 'STOCK_ITEM' &&
    (
      value.trackInventory === true ||
      value.trackLots === true ||
      value.trackSerialNumbers === true ||
      value.requiresExpiryDate === true
    )
  ) {
    return false
  }

  if (
    value.trackInventory === false &&
    (
      value.trackLots === true ||
      value.trackSerialNumbers === true ||
      value.requiresExpiryDate === true
    )
  ) {
    return false
  }

  if (
    value.requiresExpiryDate === true &&
    value.trackLots !== true
  ) {
    return false
  }

  if (
    value.kind === 'STOCK_ITEM' &&
    value.baseUnitId === null
  ) {
    return false
  }

  return true
}

const BASIC_PRODUCT_KEYS = ['name', 'categoryId', 'description', 'modelName'] as const

function isBasicProductValues(value: Record<string, unknown>): boolean {
  return isProductText(value.name, 2, 160) &&
    isProductNullableId(value.categoryId) &&
    isProductMultilineText(value.description, 4000) &&
    isProductNullableText(value.modelName, 160)
}

export function isCreateProductRequest(value: unknown): value is CreateProductRequest {
  return isProductObject(value) &&
    hasProductKeys(value, [...BASIC_PRODUCT_KEYS, 'defaultLocale'], ['openingStock', 'presetUnitCode', 'baseUnitId']) &&
    isBasicProductValues(value) &&
    ((isProductId(value.baseUnitId) && !Object.hasOwn(value, "presetUnitCode")) || (!Object.hasOwn(value, "baseUnitId") && findPresetUnit(value.presetUnitCode) !== undefined)) &&
    PRODUCT_LOCALES.includes(value.defaultLocale as ProductLocale) &&
    (!Object.hasOwn(value, 'openingStock') || isProductOpeningStockRequest(value.openingStock, isProductId(value.baseUnitId) ? 6 : value.presetUnitCode as PresetUnitCode))
}

export function isUpdateProductRequest(value: unknown): value is UpdateProductRequest {
  return isProductObject(value) &&
    hasProductKeys(value, ['productId', 'version', ...BASIC_PRODUCT_KEYS]) &&
    isProductId(value.productId) && isProductVersion(value.version) &&
    isBasicProductValues(value)
}

export function isChangeProductStatusRequest(
  value: unknown
): value is ChangeProductStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(value, ['productId', 'version', 'status']) &&
    isProductId(value.productId) &&
    isProductVersion(value.version) &&
    isProductStatus(value.status)
  )
}

export interface ProductDeletePreviewRequest extends ProductIdRequest {
  readonly version: number
}

export type ProductDeletionMode = 'DELETE' | 'REVERSE_OPENING'

export interface ProductDeletePreview {
  readonly mode: ProductDeletionMode
  readonly openingCount: number
  readonly productId: string
  readonly version: number
  readonly fingerprint: string
  readonly mediaCount: number
  readonly priceCount: number
  readonly variantCount: number
  readonly barcodeCount: number
}

export interface DeleteProductRequest extends ProductDeletePreviewRequest {
  readonly fingerprint: string
  readonly confirmed: true
}

export interface DeleteProductResult {
  readonly mode: ProductDeletionMode
  readonly deleted: true
  readonly productId: string
  readonly version: number
}

function isDeletionFingerprint(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

export function isProductDeletePreviewRequest(value: unknown): value is ProductDeletePreviewRequest {
  return isProductObject(value) && hasProductKeys(value, ['productId', 'version']) &&
    isProductId(value.productId) && isProductVersion(value.version)
}

export function isProductDeletePreview(value: unknown, request: ProductDeletePreviewRequest): value is ProductDeletePreview {
  return isProductObject(value) && hasProductKeys(value, ['productId', 'version', 'fingerprint', 'mediaCount', 'priceCount', 'variantCount', 'barcodeCount', 'mode', 'openingCount']) &&
    (value.mode === 'DELETE' || value.mode === 'REVERSE_OPENING') &&
    value.productId === request.productId && value.version === request.version && isDeletionFingerprint(value.fingerprint) &&
    [value.mediaCount, value.priceCount, value.variantCount, value.barcodeCount, value.openingCount].every(count => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
}

export function isDeleteProductRequest(value: unknown): value is DeleteProductRequest {
  return isProductObject(value) && hasProductKeys(value, ['productId', 'version', 'fingerprint', 'confirmed']) &&
    isProductId(value.productId) && isProductVersion(value.version) && isDeletionFingerprint(value.fingerprint) && value.confirmed === true
}

export function isDeleteProductResult(value: unknown, request: ProductDeletePreviewRequest): value is DeleteProductResult {
  return isProductObject(value) && hasProductKeys(value, ['deleted', 'productId', 'version', 'mode']) &&
    (value.mode === 'DELETE' || value.mode === 'REVERSE_OPENING') && value.deleted === true && value.productId === request.productId && value.version === request.version
}
export interface ProductStockRequest { readonly legalEntityId: string; readonly branchId: string; readonly productIds: readonly string[] }
export interface ProductStockRow { readonly productId: string; readonly summary: import('./inventory-overview').InventoryQuantitySummary }
export interface ProductStockResult { readonly tenantId: string; readonly legalEntityId: string; readonly branchId: string; readonly items: readonly ProductStockRow[] }
export function isProductStockRequest(value: unknown): value is ProductStockRequest {
  return isProductObject(value) && hasProductKeys(value, ['legalEntityId','branchId','productIds']) &&
    isProductId(value.legalEntityId) && isProductId(value.branchId) && Array.isArray(value.productIds) &&
    value.productIds.length > 0 && value.productIds.length <= 100 && value.productIds.every(isProductId) &&
    new Set(value.productIds).size === value.productIds.length
}
export function isMatchingProductStock(value: unknown, request: ProductStockRequest, tenantId: string): value is ProductStockResult {
  if (!isProductObject(value) || value.tenantId !== tenantId || value.legalEntityId !== request.legalEntityId ||
    value.branchId !== request.branchId || !Array.isArray(value.items) || value.items.length !== request.productIds.length) return false
  const ids = new Set<string>()
  for (const row of value.items) {
    if (!isProductObject(row) || !isProductId(row.productId) || !request.productIds.includes(row.productId) || ids.has(row.productId) || !isProductObject(row.summary)) return false
    ids.add(row.productId)
    const a = row.summary
    if (a.state === 'CURRENT') {
      if (a.reason !== null || typeof a.scale !== 'number' || !Number.isInteger(a.scale) || a.scale < 0 || a.scale > 18) return false
      const values = [a.onHand, a.reserved, a.available, a.quarantined, a.damaged]
      if (!values.every((v): v is string => typeof v === 'string' && /^(0|[1-9]\d{0,18})$/.test(v))) return false
      const [onHand,reserved,available,quarantined,damaged] = values.map(v => BigInt(v))
      if (onHand > 9223372036854775807n || onHand !== reserved + available + quarantined + damaged) return false
    } else if ((a.state !== 'UNREGISTERED' && a.state !== 'REVIEW') ||
      a.scale !== null || a.onHand !== null || a.reserved !== null || a.available !== null || a.quarantined !== null || a.damaged !== null ||
      (a.state === 'UNREGISTERED' ? a.reason !== null : !['MISSING_PROJECTION','LIMIT','UNIT_MISMATCH','STALE','INCONSISTENT'].some(v=>v===a.reason))) return false
  }
  return true
}
