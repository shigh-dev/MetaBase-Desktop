// src/shared/contracts/product-variants.ts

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

export type ProductVariantStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISCONTINUED'
  | 'ARCHIVED'

export type ProductBarcodeStatus =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'ARCHIVED'

export type ProductBarcodeFormat =
  | 'EAN_8'
  | 'EAN_13'
  | 'UPC_A'
  | 'UPC_E'
  | 'GTIN_14'
  | 'ISBN'
  | 'GS1_128'
  | 'CODE_128'
  | 'QR_CODE'
  | 'DATA_MATRIX'
  | 'INTERNAL'
  | 'OTHER'

export interface ProductChildListRequest {
  productId: string
  page: number
  pageSize: number
}

export interface ProductVariantValues {
  variantKey: string
  sku: string | null

  name: string | null
  displayName: string | null
  description: string | null

  isDefault: boolean
  isSellable: boolean
  isPurchasable: boolean
  isReturnable: boolean

  attributeSignature: string | null
  optionSummary: string | null

  manufacturerPartNumber: string | null
  modelNumber: string | null
  countryOfOriginCode: string | null

  weightGrams: string | null
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null

  sortOrder: number
}

export interface CreateProductVariantRequest
  extends ProductVariantValues {
  productId: string
}

export interface UpdateProductVariantRequest
  extends ProductVariantValues {
  productId: string
  variantId: string
  version: number
}

export interface ChangeProductVariantStatusRequest {
  productId: string
  variantId: string
  version: number
  status: ProductVariantStatus
}

export interface ProductVariantRecord
  extends ProductVariantValues {
  id: string
  tenantId: string
  productId: string
  skuNormalized: string | null
  status: ProductVariantStatus
  version: number

  barcodeCount: number
  productUnitCount: number

  activatedAt: string | null
  suspendedAt: string | null
  discontinuedAt: string | null
  archivedAt: string | null

  createdAt: string
  updatedAt: string
}

export interface ProductBarcodeValues {
  value: string
  format: ProductBarcodeFormat

  label: string | null
  description: string | null

  isPrimary: boolean
  isInternal: boolean
  isSupplierAssigned: boolean

  sortOrder: number
}

export interface CreateProductBarcodeRequest
  extends ProductBarcodeValues {
  productId: string
  productVariantId: string | null
}

export interface UpdateProductBarcodeRequest
  extends ProductBarcodeValues {
  productId: string
  barcodeId: string
  version: number
}

export interface ChangeProductBarcodeStatusRequest {
  productId: string
  barcodeId: string
  version: number
  status: ProductBarcodeStatus
}

export interface ProductBarcodeRecord
  extends ProductBarcodeValues {
  id: string
  tenantId: string
  productId: string
  productVariantId: string | null
  normalizedValue: string
  status: ProductBarcodeStatus
  version: number
  createdAt: string
  updatedAt: string
  archivedAt: string | null
}

export interface ProductChildListResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export const VARIANT_STATUSES:
  readonly ProductVariantStatus[] = [
    'DRAFT',
    'ACTIVE',
    'SUSPENDED',
    'DISCONTINUED',
    'ARCHIVED'
  ]

export const BARCODE_STATUSES:
  readonly ProductBarcodeStatus[] = [
    'ACTIVE',
    'INACTIVE',
    'ARCHIVED'
  ]

export const BARCODE_FORMATS:
  readonly ProductBarcodeFormat[] = [
    'EAN_8',
    'EAN_13',
    'UPC_A',
    'UPC_E',
    'GTIN_14',
    'ISBN',
    'GS1_128',
    'CODE_128',
    'QR_CODE',
    'DATA_MATRIX',
    'INTERNAL',
    'OTHER'
  ]

export function isScaledIntegerString(
  value: unknown,
  allowNegative = false
): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 30 &&
    (
      allowNegative
        ? /^-?(?:0|[1-9]\d*)$/.test(value)
        : /^(?:0|[1-9]\d*)$/.test(value)
    ) &&
    (
      (() => {
        try {
          const number = BigInt(value)
          return (
            number >= -(2n ** 63n) &&
            number <= (2n ** 63n) - 1n
          )
        } catch {
          return false
        }
      })()
    )
  )
}

export function isProductChildListRequest(
  value: unknown
): value is ProductChildListRequest {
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

const VARIANT_KEYS = [
  'variantKey',
  'sku',
  'name',
  'displayName',
  'description',
  'isDefault',
  'isSellable',
  'isPurchasable',
  'isReturnable',
  'attributeSignature',
  'optionSummary',
  'manufacturerPartNumber',
  'modelNumber',
  'countryOfOriginCode',
  'weightGrams',
  'lengthMm',
  'widthMm',
  'heightMm',
  'sortOrder'
] as const

function isOptionalDimension(
  value: unknown
): boolean {
  return (
    value === null ||
    isProductInteger(value, 0, 1_000_000_000)
  )
}

function validVariantValues(
  value: Record<string, unknown>
): boolean {
  return (
    isProductCode(value.variantKey) &&
    (
      value.sku === null ||
      isProductCode(value.sku)
    ) &&
    isProductNullableText(value.name, 160) &&
    isProductNullableText(value.displayName, 200) &&
    isProductNullableText(value.description, 4000) &&
    typeof value.isDefault === 'boolean' &&
    typeof value.isSellable === 'boolean' &&
    typeof value.isPurchasable === 'boolean' &&
    typeof value.isReturnable === 'boolean' &&
    isProductNullableText(value.attributeSignature, 500) &&
    isProductNullableText(value.optionSummary, 500) &&
    isProductNullableText(value.manufacturerPartNumber, 120) &&
    isProductNullableText(value.modelNumber, 120) &&
    isProductNullableText(value.countryOfOriginCode, 2) &&
    (
      value.countryOfOriginCode === null ||
      /^[A-Z]{2}$/.test(
        value.countryOfOriginCode as string
      )
    ) &&
    (
      value.weightGrams === null ||
      (
        isScaledIntegerString(value.weightGrams) &&
        BigInt(value.weightGrams) > 0n
      )
    ) &&
    isOptionalDimension(value.lengthMm) &&
    isOptionalDimension(value.widthMm) &&
    isOptionalDimension(value.heightMm) &&
    isProductInteger(value.sortOrder, -100_000, 100_000)
  )
}

export function isCreateProductVariantRequest(
  value: unknown
): value is CreateProductVariantRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', ...VARIANT_KEYS]
    ) &&
    isProductId(value.productId) &&
    validVariantValues(value)
  )
}

export function isUpdateProductVariantRequest(
  value: unknown
): value is UpdateProductVariantRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'variantId', 'version', ...VARIANT_KEYS]
    ) &&
    isProductId(value.productId) &&
    isProductId(value.variantId) &&
    isProductVersion(value.version) &&
    validVariantValues(value)
  )
}

export function isChangeProductVariantStatusRequest(
  value: unknown
): value is ChangeProductVariantStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'variantId', 'version', 'status']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.variantId) &&
    isProductVersion(value.version) &&
    VARIANT_STATUSES.includes(
      value.status as ProductVariantStatus
    )
  )
}

const BARCODE_KEYS = [
  'value',
  'format',
  'label',
  'description',
  'isPrimary',
  'isInternal',
  'isSupplierAssigned',
  'sortOrder'
] as const

export function normalizeProductBarcode(
  value: string
): string {
  return value
    .normalize('NFKC')
    .trim()
    .toUpperCase()
}

function isValidGtin(value: string): boolean {
  if (!/^\d+$/.test(value)) {
    return false
  }

  let sum = 0

  for (let i = value.length - 2, weight = 3;
    i >= 0;
    i--, weight = weight === 3 ? 1 : 3
  ) {
    sum += Number(value[i]) * weight
  }

  const digit = (10 - (sum % 10)) % 10

  return digit === Number(value.at(-1))
}

function isValidBarcodeValue(
  value: string,
  format: ProductBarcodeFormat
): boolean {
  switch (format) {
    case 'EAN_8':
      return value.length === 8 && isValidGtin(value)

    case 'EAN_13':
      return value.length === 13 && isValidGtin(value)

    case 'UPC_A':
      return value.length === 12 && isValidGtin(value)

    case 'GTIN_14':
      return value.length === 14 && isValidGtin(value)

    case 'UPC_E':
      return /^\d{8}$/.test(value)

    case 'ISBN':
      return (
        (/^\d{13}$/.test(value) && isValidGtin(value)) ||
        (
          /^\d{9}[\dX]$/.test(value) &&
          (() => {
            const sum = [...value].reduce(
              (total, char, index) =>
                total +
                (char === 'X' ? 10 : Number(char)) *
                (10 - index),
              0
            )

            return sum % 11 === 0
          })()
        )
      )

    case 'GS1_128':
    case 'CODE_128':
    case 'QR_CODE':
    case 'DATA_MATRIX':
    case 'INTERNAL':
    case 'OTHER':
      return value.length <= 256
  }
}

function validBarcodeValues(
  value: Record<string, unknown>
): boolean {
  if (
    !isProductText(value.value, 1, 256) ||
    !BARCODE_FORMATS.includes(
      value.format as ProductBarcodeFormat
    ) ||
    !isProductNullableText(value.label, 160) ||
    !isProductNullableText(value.description, 1000) ||
    typeof value.isPrimary !== 'boolean' ||
    typeof value.isInternal !== 'boolean' ||
    typeof value.isSupplierAssigned !== 'boolean' ||
    !isProductInteger(value.sortOrder, -100_000, 100_000)
  ) {
    return false
  }

  return isValidBarcodeValue(
    normalizeProductBarcode(value.value),
    value.format as ProductBarcodeFormat
  )
}

export function isCreateProductBarcodeRequest(
  value: unknown
): value is CreateProductBarcodeRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'productVariantId', ...BARCODE_KEYS]
    ) &&
    isProductId(value.productId) &&
    isProductNullableId(value.productVariantId) &&
    validBarcodeValues(value)
  )
}

export function isUpdateProductBarcodeRequest(
  value: unknown
): value is UpdateProductBarcodeRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'barcodeId', 'version', ...BARCODE_KEYS]
    ) &&
    isProductId(value.productId) &&
    isProductId(value.barcodeId) &&
    isProductVersion(value.version) &&
    validBarcodeValues(value)
  )
}

export function isChangeProductBarcodeStatusRequest(
  value: unknown
): value is ChangeProductBarcodeStatusRequest {
  return (
    isProductObject(value) &&
    hasProductKeys(
      value,
      ['productId', 'barcodeId', 'version', 'status']
    ) &&
    isProductId(value.productId) &&
    isProductId(value.barcodeId) &&
    isProductVersion(value.version) &&
    BARCODE_STATUSES.includes(
      value.status as ProductBarcodeStatus
    )
  )
}