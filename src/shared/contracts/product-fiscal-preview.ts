// src/shared/contracts/product-fiscal-preview.ts
import {
  isProductId,
  PRODUCT_STATUSES
} from './products'

import { isMatchingPriceQuote } from './price-workbench'
import { isMatchingTaxPreview } from './tax-preview'

import type {
  ProductFiscalRecord,
  ProductFiscalPreviewRequest,
  ProductFiscalPreviewResult
} from './product-fiscal'

import type { TaxCalculateRequest } from './tax'

function object(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
}

export function isMatchingFiscalRecord(
  value: unknown,
  productId: string
): value is ProductFiscalRecord {
  if (!object(value)) return false

  return isProductId(productId) &&
    value.id === productId &&
    typeof value.code === 'string' &&
    value.code.trim().length > 0 &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    PRODUCT_STATUSES.some(status => status === value.status) &&
    typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) &&
    value.version > 0 &&
    value.version <= 2147483647 &&
    typeof value.isSystemProtected === 'boolean' &&
    (
      value.taxCategoryId === null
        ? value.taxCategoryCode === null &&
          value.taxCategoryName === null
        : isProductId(value.taxCategoryId) &&
          typeof value.taxCategoryCode === 'string' &&
          value.taxCategoryCode.length > 0 &&
          typeof value.taxCategoryName === 'string' &&
          value.taxCategoryName.length > 0
    )
}

export function isMatchingFiscalPreview(
  value: unknown,
  request: ProductFiscalPreviewRequest,
  categoryId: string | null
): value is ProductFiscalPreviewResult {
  if (!object(value) || value.previewOnly !== true) {
    return false
  }

  if (value.status === 'NO_PRICE') {
    return value.price === null &&
      value.tax === null &&
      value.taxCategoryId === null
  }

  if (
    !isMatchingPriceQuote(value.price, request.quote) ||
    value.taxCategoryId !== categoryId
  ) {
    return false
  }

  if (value.status === 'NO_TAX_CATEGORY') {
    return categoryId === null &&
      value.tax === null
  }

  if (
    !isProductId(categoryId) ||
    (
      value.status !== 'CALCULATED' &&
      value.status !== 'NO_APPLICABLE_RULE'
    )
  ) {
    return false
  }

  const price = value.price

  const taxRequest: TaxCalculateRequest = {
    ...request.tax,
    productId: price.productId,
    legalEntityId: request.quote.legalEntityId ?? null,
    currencyCode: price.currencyCode,
    amountMinor: price.subtotalMinor,
    quantityScaled: price.quantityScaled,
    quantityScale: price.quantityScale,
    at: price.effectiveAt,
    priceTaxIncluded: price.taxIncluded
  }

  return isMatchingTaxPreview(
    value.tax,
    taxRequest,
    price.currencyMinorUnits
  ) && value.tax.status === value.status
}