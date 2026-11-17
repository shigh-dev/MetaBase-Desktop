// src/shared/contracts/product-details.ts

import {
  hasProductKeys,
  isProductCode,
  isProductId,
  isProductInteger,
  isProductNullableId,
  isProductNullableText,
  isProductObject,
  isProductText,
  isProductVersion
} from './products'

import {
  isScaledIntegerString
} from './product-variants'

export type ProductAttributeDataType =
  | 'TEXT'
  | 'INTEGER'
  | 'DECIMAL'
  | 'BOOLEAN'
  | 'DATE'
  | 'DATETIME'
  | 'SINGLE_SELECT'
  | 'MULTI_SELECT'
  | 'JSON'

export type ProductAttributeScope =
  | 'PRODUCT'
  | 'VARIANT'
  | 'BOTH'

export type ProductAttributeStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'DISABLED'
  | 'ARCHIVED'

export type ProductAttributeValueStatus =
  | 'ACTIVE'
  | 'SUPERSEDED'
  | 'ARCHIVED'

export type ProductUnitStatus =
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'ARCHIVED'

export type ProductConversionStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'SUPERSEDED'
  | 'ARCHIVED'

export type ProductMediaStatus =
  | 'PENDING_UPLOAD'
  | 'SCANNING'
  | 'PROCESSING'
  | 'READY'
  | 'FAILED'
  | 'ARCHIVED'
  | 'DELETED'

export interface ProductDetailListRequest {
  productId: string
  page: number
  pageSize: number
}

export interface ProductAttributeListRequest {
  page: number
  pageSize: number
  search?: string
  status?: ProductAttributeStatus | 'ALL'
}

export interface ProductAttributeOption {
  key: string
  label: string
}

export interface ProductAttributeValues {
  code: string
  name: string
  description: string | null
  helpText: string | null

  dataType: ProductAttributeDataType
  scope: ProductAttributeScope

  isRequired: boolean
  isVariantDefining: boolean
  isFilterable: boolean
  isSearchable: boolean
  isVisibleOnInvoice: boolean

  allowMultipleValues: boolean
  allowCustomOption: boolean

  decimalScale: number
  minLength: number | null
  maxLength: number | null

  optionValues: ProductAttributeOption[]
  attributeGroupKey: string | null
  sortOrder: number
}

export interface CreateProductAttributeRequest
  extends ProductAttributeValues {}

export interface UpdateProductAttributeRequest
  extends ProductAttributeValues {
  attributeId: string
  version: number
}

export interface ChangeProductAttributeStatusRequest {
  attributeId: string
  version: number
  status: ProductAttributeStatus
}

export interface ProductAttributeRecord
  extends ProductAttributeValues {
  id: string
  tenantId: string
  status: ProductAttributeStatus
  isSystemProtected?: boolean
  valueCount: number
  version: number
  createdAt: string
  updatedAt: string
}

export interface ProductAttributeInputValue {
  text?: string
  integer?: string
  decimal?: string
  boolean?: boolean
  date?: string
  dateTime?: string
  optionKey?: string
  optionKeys?: string[]
  json?: unknown
}

export interface SaveProductAttributeValueRequest {
  productId: string
  productVariantId: string | null
  attributeId: string
  version: number | null
  value: ProductAttributeInputValue
}

export interface ArchiveProductAttributeValueRequest {
  productId: string
  attributeValueId: string
  version: number
}

export interface ProductAttributeValueRecord {
  id: string
  productId: string
  productVariantId: string | null
  attributeId: string
  status: ProductAttributeValueStatus
  value: ProductAttributeInputValue
  version: number
  updatedAt: string
}

export interface ProductUnitValues {
  productId: string
  productVariantId: string | null
  unitId: string
  unitOwnerKey: string

  code: string | null
  displayName: string | null
  shortName: string | null
  description: string | null

  isBaseUnit: boolean
  isStockUnit: boolean
  isSalesUnit: boolean
  isPurchaseUnit: boolean

  isDefaultSalesUnit: boolean
  isDefaultPurchaseUnit: boolean
  isDefaultStockUnit: boolean

  allowFractionalQuantity: boolean
  quantityScale: number

  quantityStepScaled: string | null
  minimumSaleQuantityScaled: string | null
  maximumSaleQuantityScaled: string | null
  minimumPurchaseQuantityScaled: string | null
  maximumPurchaseQuantityScaled: string | null

  packagingLabel: string | null
  packagingCode: string | null
  unitsPerPackageNumerator: string | null
  unitsPerPackageDenominator: string | null

  sortOrder: number
}

export interface CreateProductUnitRequest
  extends ProductUnitValues {}

export interface UpdateProductUnitRequest
  extends ProductUnitValues {
  productUnitId: string
  version: number
}

export interface ChangeProductUnitStatusRequest {
  productId: string
  productUnitId: string
  version: number
  status: ProductUnitStatus
}

export interface ProductUnitRecord
  extends ProductUnitValues {
  id: string
  targetKey: string
  status: ProductUnitStatus
  version: number
  unitName: string
  unitSymbol: string | null
  createdAt: string
  updatedAt: string
}

export interface ProductConversionValues {
  productId: string

  fromUnitId: string
  fromUnitOwnerKey: string

  toUnitId: string
  toUnitOwnerKey: string

  numerator: string
  denominator: string
  isExact: boolean
  resultQuantityScale: number

  description: string | null
  effectiveFrom: string
  effectiveUntil: string | null
}

export interface CreateProductConversionRequest
  extends ProductConversionValues {}

export interface UpdateProductConversionRequest
  extends ProductConversionValues {
  conversionId: string
  version: number
}

export interface ChangeProductConversionStatusRequest {
  productId: string
  conversionId: string
  version: number
  status: ProductConversionStatus
}

export interface ProductConversionRecord
  extends ProductConversionValues {
  id: string
  status: ProductConversionStatus
  version: number
  approvedAt: string | null
  activatedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ProductMediaImportRequest {
  productId: string
  productVariantId: string | null
}

export interface ProductMediaUpdateRequest {
  productId: string
  mediaAssetId: string
  version: number
  caption: string | null
  altText: string | null
  sortOrder: number
}

export interface ProductMediaArchiveRequest {
  productId: string
  mediaAssetId: string
  version: number
}

export interface ProductMediaReadRequest {
  productId: string
  mediaAssetId: string
  variantKey?: string
}

export interface ProductMediaRecord {
  id: string
  productId: string
  productVariantId: string | null
  status: ProductMediaStatus
  originalFileName: string | null
  displayName: string | null
  caption: string | null
  altText: string | null
  mimeType: string | null
  width: number | null
  height: number | null
  sizeBytes: string | null
  sortOrder: number
  version: number
  createdAt: string
}

export interface ProductMediaReadResult {
  mimeType: string
  base64: string
}

export interface ProductDetailListResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

const ATTRIBUTE_DATA_TYPES:
  readonly ProductAttributeDataType[] = [
    'TEXT',
    'INTEGER',
    'DECIMAL',
    'BOOLEAN',
    'DATE',
    'DATETIME',
    'SINGLE_SELECT',
    'MULTI_SELECT',
    'JSON'
  ]

const ATTRIBUTE_SCOPES:
  readonly ProductAttributeScope[] = [
    'PRODUCT',
    'VARIANT',
    'BOTH'
  ]

const ATTRIBUTE_STATUSES:
  readonly ProductAttributeStatus[] = [
    'DRAFT',
    'ACTIVE',
    'DISABLED',
    'ARCHIVED'
  ]

const UNIT_STATUSES:
  readonly ProductUnitStatus[] = [
    'ACTIVE',
    'SUSPENDED',
    'ARCHIVED'
  ]

const CONVERSION_STATUSES:
  readonly ProductConversionStatus[] = [
    'DRAFT',
    'ACTIVE',
    'SUSPENDED',
    'SUPERSEDED',
    'ARCHIVED'
  ]

export function isProductDetailListRequest(
  value: unknown
): value is ProductDetailListRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'page', 'pageSize']
    ) &&
    isProductId(value.productId) &&
    isProductInteger(value.page, 1, 1_000_000) &&
    isProductInteger(value.pageSize, 1, 100)
  )
}

export function isProductAttributeListRequest(
  value: unknown
): value is ProductAttributeListRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['page', 'pageSize'],
      ['search', 'status']
    ) &&
    isProductInteger(value.page, 1, 1_000_000) &&
    isProductInteger(value.pageSize, 1, 100) &&
    (
      value.search === undefined ||
      (
        typeof value.search === 'string' &&
        value.search.length <= 100
      )
    ) &&
    (
      value.status === undefined ||
      value.status === 'ALL' ||
      ATTRIBUTE_STATUSES.includes(
        value.status as ProductAttributeStatus
      )
    )
  )
}

const ATTRIBUTE_KEYS = [
  'code',
  'name',
  'description',
  'helpText',
  'dataType',
  'scope',
  'isRequired',
  'isVariantDefining',
  'isFilterable',
  'isSearchable',
  'isVisibleOnInvoice',
  'allowMultipleValues',
  'allowCustomOption',
  'decimalScale',
  'minLength',
  'maxLength',
  'optionValues',
  'attributeGroupKey',
  'sortOrder'
] as const

function validAttributeValues(
  value: Record<string, unknown>
): boolean {
  const options = value.optionValues

  if (
    !isProductCode(value.code) ||
    !isProductText(value.name, 2, 160) ||
    !isProductNullableText(value.description, 4000) ||
    !isProductNullableText(value.helpText, 1000) ||
    !ATTRIBUTE_DATA_TYPES.includes(
      value.dataType as ProductAttributeDataType
    ) ||
    !ATTRIBUTE_SCOPES.includes(
      value.scope as ProductAttributeScope
    ) ||
    !isProductInteger(value.decimalScale, 0, 12) ||
    !isProductInteger(value.sortOrder, -100_000, 100_000) ||
    !isProductNullableText(
      value.attributeGroupKey,
      100
    )
  ) {
    return false
  }

  for (const key of [
    'isRequired',
    'isVariantDefining',
    'isFilterable',
    'isSearchable',
    'isVisibleOnInvoice',
    'allowMultipleValues',
    'allowCustomOption'
  ]) {
    if (typeof value[key] !== 'boolean') {
      return false
    }
  }

  if (
    (
      value.minLength !== null &&
      !isProductInteger(value.minLength, 0, 10000)
    ) ||
    (
      value.maxLength !== null &&
      !isProductInteger(value.maxLength, 1, 10000)
    )
  ) {
    return false
  }

  if (
    value.minLength !== null &&
    value.maxLength !== null &&
    (value.minLength as number) >
      (value.maxLength as number)
  ) {
    return false
  }

  if (
    !Array.isArray(options) ||
    options.length > 100
  ) {
    return false
  }

  const keys = new Set<string>()

  for (const option of options) {
    if (
      !isProductObject(option) ||
      !hasProductKeys(
        option,
        ['key', 'label']
      ) ||
      !isProductCode(option.key) ||
      !isProductText(option.label, 1, 160) ||
      keys.has(option.key)
    ) {
      return false
    }

    keys.add(option.key)
  }

  if (
    (
      value.dataType === 'SINGLE_SELECT' ||
      value.dataType === 'MULTI_SELECT'
    ) &&
    options.length === 0 &&
    value.allowCustomOption === false
  ) {
    return false
  }

  return true
}

export function isCreateProductAttributeRequest(
  value: unknown
): value is CreateProductAttributeRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(value, ATTRIBUTE_KEYS) &&
    validAttributeValues(value)
  )
}

export function isUpdateProductAttributeRequest(
  value: unknown
): value is UpdateProductAttributeRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['attributeId', 'version', ...ATTRIBUTE_KEYS]
    ) &&
    isProductId(value.attributeId) &&
    isProductVersion(value.version) &&
    validAttributeValues(value)
  )
}

export function isChangeProductAttributeStatusRequest(
  value: unknown
): value is ChangeProductAttributeStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['attributeId', 'version', 'status']
    ) &&
    isProductId(value.attributeId) &&
    isProductVersion(value.version) &&
    ATTRIBUTE_STATUSES.includes(
      value.status as ProductAttributeStatus
    )
  )
}

export function isSaveProductAttributeValueRequest(
  value: unknown
): value is SaveProductAttributeValueRequest {
  if (
    !isProductObject(value) ||
    !hasProductKeys(
      value,
      [
        'productId',
        'productVariantId',
        'attributeId',
        'version',
        'value'
      ]
    ) ||
    !isProductId(value.productId) ||
    !isProductNullableId(value.productVariantId) ||
    !isProductId(value.attributeId) ||
    (
      value.version !== null &&
      !isProductVersion(value.version)
    ) ||
    !isProductObject(value.value)
  ) {
    return false
  }

  const entry = value.value
  const allowed = [
    'text',
    'integer',
    'decimal',
    'boolean',
    'date',
    'dateTime',
    'optionKey',
    'optionKeys',
    'json'
  ]

  if (
    Object.keys(entry).length !== 1 ||
    !Object.keys(entry).every(
      (key) => allowed.includes(key)
    )
  ) {
    return false
  }

  const [key] = Object.keys(entry)
  const raw = entry[key]

  switch (key) {
    case 'text':
      return isProductText(raw, 1, 10000)

    case 'integer':
      return isScaledIntegerString(raw, true)

    case 'decimal':
      return (
        typeof raw === 'string' &&
        /^-?\d+(?:\.\d{1,12})?$/.test(raw) &&
        raw.length <= 40
      )

    case 'boolean':
      return typeof raw === 'boolean'

    case 'date':
      return (
        typeof raw === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
        !Number.isNaN(Date.parse(`${raw}T00:00:00Z`))
      )

    case 'dateTime':
      return (
        typeof raw === 'string' &&
        raw.length <= 40 &&
        !Number.isNaN(Date.parse(raw))
      )

    case 'optionKey':
      return isProductCode(raw)

    case 'optionKeys':
      return (
        Array.isArray(raw) &&
        raw.length >= 1 &&
        raw.length <= 100 &&
        raw.every(isProductCode) &&
        new Set(raw).size === raw.length
      )

    case 'json':
      try {
        return JSON.stringify(raw).length <= 16_384
      } catch {
        return false
      }

    default:
      return false
  }
}

export function isArchiveProductAttributeValueRequest(
  value: unknown
): value is ArchiveProductAttributeValueRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'attributeValueId', 'version']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.attributeValueId) &&
    isProductVersion(value.version)
  )
}

const PRODUCT_UNIT_KEYS = [
  'productId',
  'productVariantId',
  'unitId',
  'unitOwnerKey',
  'code',
  'displayName',
  'shortName',
  'description',
  'isBaseUnit',
  'isStockUnit',
  'isSalesUnit',
  'isPurchaseUnit',
  'isDefaultSalesUnit',
  'isDefaultPurchaseUnit',
  'isDefaultStockUnit',
  'allowFractionalQuantity',
  'quantityScale',
  'quantityStepScaled',
  'minimumSaleQuantityScaled',
  'maximumSaleQuantityScaled',
  'minimumPurchaseQuantityScaled',
  'maximumPurchaseQuantityScaled',
  'packagingLabel',
  'packagingCode',
  'unitsPerPackageNumerator',
  'unitsPerPackageDenominator',
  'sortOrder'
] as const

function validProductUnitValues(
  value: Record<string, unknown>
): boolean {
  if (
    !isProductId(value.productId) ||
    !isProductNullableId(value.productVariantId) ||
    !isProductId(value.unitId) ||
    !isProductText(value.unitOwnerKey, 1, 100) ||
    !isProductNullableText(value.code, 40) ||
    !isProductNullableText(value.displayName, 160) ||
    !isProductNullableText(value.shortName, 40) ||
    !isProductNullableText(value.description, 1000) ||
    !isProductNullableText(value.packagingLabel, 160) ||
    !isProductNullableText(value.packagingCode, 80) ||
    !isProductInteger(value.quantityScale, 0, 12) ||
    !isProductInteger(value.sortOrder, -100_000, 100_000)
  ) {
    return false
  }

  for (const key of [
    'isBaseUnit',
    'isStockUnit',
    'isSalesUnit',
    'isPurchaseUnit',
    'isDefaultSalesUnit',
    'isDefaultPurchaseUnit',
    'isDefaultStockUnit',
    'allowFractionalQuantity'
  ]) {
    if (typeof value[key] !== 'boolean') {
      return false
    }
  }

  for (const key of [
    'quantityStepScaled',
    'minimumSaleQuantityScaled',
    'maximumSaleQuantityScaled',
    'minimumPurchaseQuantityScaled',
    'maximumPurchaseQuantityScaled',
    'unitsPerPackageNumerator',
    'unitsPerPackageDenominator'
  ]) {
    const raw = value[key]

    if (
      raw !== null &&
      (
        !isScaledIntegerString(raw) ||
        BigInt(raw) <= 0n
      )
    ) {
      return false
    }
  }

  if (
    (value.isDefaultSalesUnit && !value.isSalesUnit) ||
    (value.isDefaultPurchaseUnit && !value.isPurchaseUnit) ||
    (value.isDefaultStockUnit && !value.isStockUnit)
  ) {
    return false
  }

  return (
    (
      value.unitsPerPackageNumerator === null &&
      value.unitsPerPackageDenominator === null
    ) ||
    (
      value.unitsPerPackageNumerator !== null &&
      value.unitsPerPackageDenominator !== null
    )
  )
}

export function isCreateProductUnitRequest(
  value: unknown
): value is CreateProductUnitRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(value, PRODUCT_UNIT_KEYS) &&
    validProductUnitValues(value)
  )
}

export function isUpdateProductUnitRequest(
  value: unknown
): value is UpdateProductUnitRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productUnitId', 'version', ...PRODUCT_UNIT_KEYS]
    ) &&
    isProductId(value.productUnitId) &&
    isProductVersion(value.version) &&
    validProductUnitValues(value)
  )
}

export function isChangeProductUnitStatusRequest(
  value: unknown
): value is ChangeProductUnitStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'productUnitId', 'version', 'status']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.productUnitId) &&
    isProductVersion(value.version) &&
    UNIT_STATUSES.includes(
      value.status as ProductUnitStatus
    )
  )
}

const CONVERSION_KEYS = [
  'productId',
  'fromUnitId',
  'fromUnitOwnerKey',
  'toUnitId',
  'toUnitOwnerKey',
  'numerator',
  'denominator',
  'isExact',
  'resultQuantityScale',
  'description',
  'effectiveFrom',
  'effectiveUntil'
] as const

function isIsoDateTime(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(
      value
    ) &&
    Number.isFinite(Date.parse(value))
  )
}

function validConversionValues(
  value: Record<string, unknown>
): boolean {
  if (
    !isProductId(value.productId) ||
    !isProductId(value.fromUnitId) ||
    !isProductId(value.toUnitId) ||
    !isProductText(value.fromUnitOwnerKey, 1, 100) ||
    !isProductText(value.toUnitOwnerKey, 1, 100) ||
    !isScaledIntegerString(value.numerator) ||
    !isScaledIntegerString(value.denominator) ||
    BigInt(value.numerator) <= 0n ||
    BigInt(value.denominator) <= 0n ||
    typeof value.isExact !== 'boolean' ||
    !isProductInteger(value.resultQuantityScale, 0, 12) ||
    !isProductNullableText(value.description, 1000) ||
    !isIsoDateTime(value.effectiveFrom) ||
    (
      value.effectiveUntil !== null &&
      !isIsoDateTime(value.effectiveUntil)
    )
  ) {
    return false
  }

  if (
    value.fromUnitId === value.toUnitId &&
    value.fromUnitOwnerKey === value.toUnitOwnerKey
  ) {
    return false
  }

  return (
    value.effectiveUntil === null ||
    Date.parse(value.effectiveUntil as string) >
      Date.parse(value.effectiveFrom as string)
  )
}

export function isCreateProductConversionRequest(
  value: unknown
): value is CreateProductConversionRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(value, CONVERSION_KEYS) &&
    validConversionValues(value)
  )
}

export function isUpdateProductConversionRequest(
  value: unknown
): value is UpdateProductConversionRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['conversionId', 'version', ...CONVERSION_KEYS]
    ) &&
    isProductId(value.conversionId) &&
    isProductVersion(value.version) &&
    validConversionValues(value)
  )
}

export function isChangeProductConversionStatusRequest(
  value: unknown
): value is ChangeProductConversionStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'conversionId', 'version', 'status']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.conversionId) &&
    isProductVersion(value.version) &&
    CONVERSION_STATUSES.includes(
      value.status as ProductConversionStatus
    )
  )
}

export function isProductMediaImportRequest(
  value: unknown
): value is ProductMediaImportRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'productVariantId']
    ) &&
    isProductId(value.productId) &&
    isProductNullableId(value.productVariantId)
  )
}

export function isProductMediaUpdateRequest(
  value: unknown
): value is ProductMediaUpdateRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      [
        'productId',
        'mediaAssetId',
        'version',
        'caption',
        'altText',
        'sortOrder'
      ]
    ) &&
    isProductId(value.productId) &&
    isProductId(value.mediaAssetId) &&
    isProductVersion(value.version) &&
    isProductNullableText(value.caption, 500) &&
    isProductNullableText(value.altText, 500) &&
    isProductInteger(value.sortOrder, -100_000, 100_000)
  )
}

export function isProductMediaArchiveRequest(
  value: unknown
): value is ProductMediaArchiveRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'mediaAssetId', 'version']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.mediaAssetId) &&
    isProductVersion(value.version)
  )
}

export function isProductMediaReadRequest(
  value: unknown
): value is ProductMediaReadRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'mediaAssetId'],
      ['variantKey']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.mediaAssetId) &&
    (
      value.variantKey === undefined ||
      isProductText(value.variantKey, 1, 80)
    )
  )
}