import { isPriceQuoteRequest } from './pricing'
import type { PriceQuoteRequest, PriceQuoteResult } from './pricing'
import { isTaxCalculateRequest } from './tax'
import type { TaxCalculateRequest, TaxCalculateResult, TaxMovement } from './tax'

export const PRODUCT_FISCAL_METHODS = {
  GET: 'tax.product-category.get',
  SET: 'tax.product-category.set',
  PREVIEW: 'pricing.fiscal.preview'
} as const

export interface ProductFiscalRecord {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly status: string
  readonly version: number
  readonly isSystemProtected: boolean
  readonly taxCategoryId: string | null
  readonly taxCategoryCode: string | null
  readonly taxCategoryName: string | null
}

export interface ProductFiscalGetRequest {
  readonly productId: string
}

export interface ProductFiscalSetRequest {
  readonly productId: string
  readonly version: number
  readonly taxCategoryId: string | null
}

export interface ProductFiscalTaxContext {
  readonly partyId: string | null
  readonly transactionType: 'SALE' | 'PURCHASE'
  readonly movement: TaxMovement
  readonly countryCode: string
  readonly regionCode: string | null
  readonly cityCode: string | null
  readonly jurisdictionCode: string | null
}

export interface ProductFiscalPreviewRequest {
  readonly quote: PriceQuoteRequest
  readonly tax: ProductFiscalTaxContext
}

export type ProductFiscalPreviewStatus =
  'NO_PRICE' | 'NO_TAX_CATEGORY' | 'NO_APPLICABLE_RULE' | 'CALCULATED'

export interface ProductFiscalPreviewResult {
  readonly status: ProductFiscalPreviewStatus
  readonly price: PriceQuoteResult | null
  readonly tax: TaxCalculateResult | null
  readonly taxCategoryId: string | null
  readonly previewOnly: true
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value)
  return keys.length === expected.length && keys.every((key) => expected.includes(key))
}

function uuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function nullableUuid(value: unknown): value is string | null {
  return value === null || uuid(value)
}

export function isProductFiscalGetRequest(value: unknown): value is ProductFiscalGetRequest {
  return object(value) && exactKeys(value, ['productId']) && uuid(value.productId)
}

export function isProductFiscalSetRequest(value: unknown): value is ProductFiscalSetRequest {
  return object(value) &&
    exactKeys(value, ['productId', 'version', 'taxCategoryId']) &&
    uuid(value.productId) && nullableUuid(value.taxCategoryId) &&
    typeof value.version === 'number' && Number.isSafeInteger(value.version) &&
    value.version >= 1 && value.version < 2_147_483_647
}

export function isProductFiscalPreviewRequest(value: unknown): value is ProductFiscalPreviewRequest {
  if (!object(value) || !exactKeys(value, ['quote', 'tax']) ||
      !isPriceQuoteRequest(value.quote) || !object(value.tax)) return false

  const tax = value.tax
  if (!exactKeys(tax, [
    'partyId', 'transactionType', 'movement', 'countryCode',
    'regionCode', 'cityCode', 'jurisdictionCode'
  ])) return false

  const complete: TaxCalculateRequest = {
    productId: value.quote.productId,
    partyId: tax.partyId as string | null,
    legalEntityId: value.quote.legalEntityId ?? null,
    currencyCode: value.quote.currencyCode,
    amountMinor: '0',
    quantityScaled: value.quote.quantityScaled,
    quantityScale: value.quote.quantityScale,
    at: value.quote.at,
    transactionType: tax.transactionType as 'SALE' | 'PURCHASE',
    movement: tax.movement as TaxMovement,
    countryCode: tax.countryCode as string,
    regionCode: tax.regionCode as string | null,
    cityCode: tax.cityCode as string | null,
    jurisdictionCode: tax.jurisdictionCode as string | null,
    priceTaxIncluded: false
  }

  return isTaxCalculateRequest(complete)
}
