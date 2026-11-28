// src/shared/contracts/price-workbench.ts

import {
  isMoneyScale,
  isCurrencyCode,
  isCurrencyMinorUnits,
  isMoneyRoundingMode,
  isNonNegativeScaledIntegerString,
  isPositiveScaledIntegerString
} from './money'

import {
  PRICE_CHANGE_TYPES,
  PRICE_CHANGE_REASONS
} from './pricing'

import type {
  PriceChangeRecord,
  PriceQuoteRequest,
  PriceQuoteResult
} from './pricing'

import type { ProductUnitRecord } from './product-details'

export interface PriceHistoryRecord extends PriceChangeRecord {
  readonly priceListName: string | null
  readonly priceListCode: string | null
  readonly unitName: string
  readonly variantName: string | null
}

export interface PriceHistoryResult {
  readonly items: readonly PriceHistoryRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isPricingId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
}

function nullableText(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function nullableMoney(value: unknown): boolean {
  return value === null || isNonNegativeScaledIntegerString(value)
}

export function isPriceHistoryRecord(
  value: unknown,
  tenantId: string,
  productId: string,
  itemId: string | null
): value is PriceHistoryRecord {
  if (!object(value)) return false

  return value.tenantId === tenantId &&
    value.productId === productId &&
    isPricingId(value.id) &&
    isPricingId(value.eventId) &&
    (itemId === null || value.priceListItemId === itemId) &&
    (
      value.source === 'PRICE_LIST_ITEM' ||
      value.source === 'BRANCH_PRICE'
    ) &&
    PRICE_CHANGE_TYPES.some((part) => part === value.changeType) &&
    PRICE_CHANGE_REASONS.some((part) => part === value.reason) &&
    isCurrencyCode(value.currencyCode) &&
    isMoneyScale(value.unitPriceScale) &&
    nullableMoney(value.oldUnitPriceScaled) &&
    nullableMoney(value.newUnitPriceScaled) &&
    nullableText(value.oldStatus) &&
    nullableText(value.newStatus) &&
    nullableText(value.reasonDetail) &&
    nullableText(value.priceListName) &&
    nullableText(value.priceListCode) &&
    nullableText(value.variantName) &&
    typeof value.unitName === 'string' &&
    typeof value.occurredAt === 'string' &&
    Number.isFinite(Date.parse(value.occurredAt)) &&
    typeof value.effectiveAt === 'string' &&
    Number.isFinite(Date.parse(value.effectiveAt))
}

export function isMatchingPriceQuote(
  value: unknown,
  request: PriceQuoteRequest
): value is PriceQuoteResult {
  if (!object(value)) return false

  return value.productId === request.productId &&
    value.productVariantId === request.productVariantId &&
    value.currencyCode === request.currencyCode &&
    value.quantityScaled === request.quantityScaled &&
    value.quantityScale === request.quantityScale &&
    (
      !request.priceListId ||
      value.priceListId === request.priceListId
    ) &&
    isPricingId(value.priceListId) &&
    isPricingId(value.priceListItemId) &&
    isCurrencyMinorUnits(value.currencyMinorUnits) &&
    isNonNegativeScaledIntegerString(value.unitPriceScaled) &&
    isNonNegativeScaledIntegerString(value.subtotalMinor) &&
    isMoneyScale(value.unitPriceScale) &&
    isMoneyRoundingMode(value.roundingMode) &&
    typeof value.taxIncluded === 'boolean' &&
    typeof value.effectiveAt === 'string' &&
    Date.parse(value.effectiveAt) === Date.parse(request.at)
}

export function isWorkbenchQuantity(
  value: string,
  unit: ProductUnitRecord,
  purchase: boolean
): boolean {
  if (
    !isPositiveScaledIntegerString(value) ||
    !isMoneyScale(unit.quantityScale) ||
    unit.status !== 'ACTIVE' ||
    (purchase ? !unit.isPurchaseUnit : !unit.isSalesUnit)
  ) return false

  const amount = BigInt(value)
  const factor = 10n ** BigInt(unit.quantityScale)

  if (
    !unit.allowFractionalQuantity &&
    amount % factor !== 0n
  ) return false

  const minimum = purchase
    ? unit.minimumPurchaseQuantityScaled
    : unit.minimumSaleQuantityScaled

  const maximum = purchase
    ? unit.maximumPurchaseQuantityScaled
    : unit.maximumSaleQuantityScaled

  const step = unit.quantityStepScaled

  if (
    minimum !== null &&
    (
      !isNonNegativeScaledIntegerString(minimum) ||
      amount < BigInt(minimum)
    )
  ) return false

  if (
    maximum !== null &&
    (
      !isNonNegativeScaledIntegerString(maximum) ||
      amount > BigInt(maximum)
    )
  ) return false

  if (
    step !== null &&
    (
      !isPositiveScaledIntegerString(step) ||
      amount % BigInt(step) !== 0n
    )
  ) return false

  return true
}