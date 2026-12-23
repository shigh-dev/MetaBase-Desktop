// src/shared/contracts/price-item-entry.ts

import { isInventoryPositiveInt64 } from './inventory-validation'
import { parseLocalizedMoney } from './money-input'
import type { PriceListItemRecord } from './pricing'

export const REGISTER_PRICE_ITEM = 'pricing.items.register'

export interface PurchaseReferenceEntry {
  readonly priceListId: string
  readonly priceListVersion: number
  readonly productUnitId: string
  readonly productUnitVersion: number
  readonly unitPriceScaled: string
}

export interface RegisterPriceItemRequest {
  readonly priceListId: string
  readonly priceListVersion: number
  readonly productId: string
  readonly productVariantId: string | null
  readonly productUnitId: string
  readonly productUnitVersion: number
  readonly unitPriceScaled: string
  readonly purchaseReference?: PurchaseReferenceEntry
}

/** Returned by the internal atomic registration workflow; the old RPC still returns primary. */
export interface RegisteredProductPrices {
  readonly primary: PriceListItemRecord
  readonly purchaseReference: PriceListItemRecord | null
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function version(value: unknown): boolean {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 2147483647
}

export function isRegisterPriceItemRequest(
  value: unknown
): value is RegisterPriceItemRequest {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) return false

  const row = value as Record<string, unknown>

  const keys = [
    'priceListId',
    'priceListVersion',
    'productId',
    'productVariantId',
    'productUnitId',
    'productUnitVersion',
    'unitPriceScaled'
  ]

  const optionalPurchase = Object.hasOwn(row, 'purchaseReference')
  return Object.keys(row).length === keys.length + Number(optionalPurchase) &&
    keys.every((key) => Object.hasOwn(row, key)) &&
    id(row.priceListId) &&
    version(row.priceListVersion) &&
    id(row.productId) &&
    (
      row.productVariantId === null ||
      id(row.productVariantId)
    ) &&
    id(row.productUnitId) &&
    version(row.productUnitVersion) &&
    isInventoryPositiveInt64(row.unitPriceScaled) &&
    (!optionalPurchase || (isPurchaseReferenceEntry(row.purchaseReference) &&
      row.purchaseReference.priceListId !== row.priceListId))
}

function isPurchaseReferenceEntry(value: unknown): value is PurchaseReferenceEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  const keys = ['priceListId', 'priceListVersion', 'productUnitId', 'productUnitVersion', 'unitPriceScaled']
  return Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key)) &&
    id(row.priceListId) && version(row.priceListVersion) && id(row.productUnitId) &&
    version(row.productUnitVersion) && isInventoryPositiveInt64(row.unitPriceScaled)
}

export interface PriceUnitChoice {
  readonly id: string
  readonly productVariantId: string | null
  readonly status: string
  readonly isSalesUnit: boolean
  readonly isPurchaseUnit: boolean
  readonly isDefaultSalesUnit: boolean
  readonly isDefaultPurchaseUnit: boolean
}

export function selectDefaultPriceUnit<
  T extends PriceUnitChoice
>(
  rows: readonly T[],
  variantId: string | null,
  purchase: boolean
): T | null {
  const defaults = rows.filter((row) =>
    row.status === 'ACTIVE' &&
    (
      purchase
        ? row.isPurchaseUnit && row.isDefaultPurchaseUnit
        : row.isSalesUnit && row.isDefaultSalesUnit
    )
  )

  const specific = variantId === null
    ? []
    : defaults.filter(
        (row) => row.productVariantId === variantId
      )

  const choices = specific.length
    ? specific
    : defaults.filter(
        (row) => row.productVariantId === null
      )

  return choices.length === 1
    ? choices[0]
    : null
}

export function localizedPriceToScaled(
  value: string,
  scale: number
): string | null {
  return parseLocalizedMoney(value, scale)
}
