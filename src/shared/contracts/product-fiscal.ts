// src/shared/contracts/product-fiscal.ts

export const PRODUCT_FISCAL_METHODS = {
  GET: 'tax.product-category.get',
  SET: 'tax.product-category.set'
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
