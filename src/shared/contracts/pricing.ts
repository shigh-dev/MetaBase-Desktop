// src/shared/contracts/pricing.ts

import {
  isCurrencyCode,
  hasOnlyMoneyKeys,
  isMoneyRecord,
  isMoneyRoundingMode,
  isMoneyScale,
  isNonNegativeScaledIntegerString} from './money'
import type { MoneyRoundingMode } from './money'
import { hasExactInventoryKeys, isInventoryUuid } from './inventory-validation'
import { openingRateFraction } from './inventory-opening-fx'

export const PRICING_METHODS = {
  CURRENCIES_RATES: 'pricing.currencies.rates',
  CURRENCIES_SET_RATE: 'pricing.currencies.set-rate',
  CURRENCIES_LIST: 'pricing.currencies.list',
  CURRENCIES_GET: 'pricing.currencies.get',
  CURRENCIES_CREATE: 'pricing.currencies.create',
  LISTS_LIST: 'pricing.lists.list',
  LISTS_GET: 'pricing.lists.get',
  LISTS_CREATE: 'pricing.lists.create',
  LISTS_UPDATE: 'pricing.lists.update',
  LISTS_STATUS: 'pricing.lists.status',
  LISTS_DELETE: 'pricing.lists.delete',
  LISTS_CUSTOM_TYPES: 'pricing.lists.custom-types',
  ITEMS_LIST: 'pricing.items.list',
  ITEMS_CREATE: 'pricing.items.create',
  ITEMS_UPDATE: 'pricing.items.update',
  ITEMS_STATUS: 'pricing.items.status'
} as const

export interface CurrencyRatesRequest {
  readonly legalEntityId: string
}

export interface SetCurrencyRateRequest extends CurrencyRatesRequest {
  readonly currencyCode: string
  readonly functionalCurrencyCode: string
  readonly previousRateId: string | null
  readonly rate: string
}

export function isCurrencyRatesRequest(value: unknown): value is CurrencyRatesRequest {
  return isMoneyRecord(value) && hasExactInventoryKeys(value, ['legalEntityId']) &&
    isInventoryUuid(value.legalEntityId)
}

export function isSetCurrencyRateRequest(value: unknown): value is SetCurrencyRateRequest {
  return isMoneyRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'currencyCode', 'functionalCurrencyCode', 'previousRateId', 'rate']) &&
    isInventoryUuid(value.legalEntityId) && isCurrencyCode(value.currencyCode) &&
    isCurrencyCode(value.functionalCurrencyCode) && value.currencyCode !== value.functionalCurrencyCode &&
    (value.previousRateId === null || isInventoryUuid(value.previousRateId)) &&
    typeof value.rate === 'string' && openingRateFraction(value.rate)?.rate === value.rate
}

export const PRICE_LIST_TYPES = [
  'RETAIL', 'WHOLESALE', 'CONTRACT', 'PURCHASE_REFERENCE', 'OTHER'
] as const
export type PriceListType = (typeof PRICE_LIST_TYPES)[number]

export const PRICE_LIST_STATUSES = [
  'DRAFT', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'ARCHIVED'
] as const
export type PriceListStatus = (typeof PRICE_LIST_STATUSES)[number]

export const PRICE_LIST_ITEM_STATUSES = [
  'DRAFT', 'ACTIVE', 'SUSPENDED', 'SUPERSEDED', 'ARCHIVED'
] as const
export type PriceListItemStatus = (typeof PRICE_LIST_ITEM_STATUSES)[number]

export const PRICE_CHANGE_REASONS = [
  'MANUAL', 'COST_CHANGE', 'MARKET_CHANGE', 'PROMOTION',
  'CONTRACT', 'CORRECTION', 'IMPORT', 'OTHER'
] as const
export type PriceChangeReason = (typeof PRICE_CHANGE_REASONS)[number]

export type CurrencyStatus = 'ACTIVE' | 'INACTIVE' | 'HISTORICAL'
export type FilterAll<T extends string> = T | 'ALL'

export interface PricingPageRequest {
  readonly page: number
  readonly pageSize: number
}

export interface PricingPageResult<T> extends PricingPageRequest {
  readonly items: readonly T[]
  readonly total: number
}

export interface CurrencyRecord {
  readonly id: string
  readonly code: string
  readonly numericCode: string | null
  readonly name: string
  readonly nativeName: string | null
  readonly symbol: string | null
  readonly narrowSymbol: string | null
  readonly minorUnits: number
  readonly status: CurrencyStatus
  readonly isIso4217: boolean
  readonly isCustom: boolean
  readonly description: string | null
  readonly version: number
}

export interface CurrencyListRequest extends PricingPageRequest {
  readonly search?: string
  readonly status?: FilterAll<CurrencyStatus>
}
export interface CurrencyGetRequest {
  readonly currencyCode: string
}
export type CurrencyListResult = PricingPageResult<CurrencyRecord>

export interface CreateCurrencyRequest {
  readonly code: string
  readonly name: string
  readonly nativeName: string | null
  readonly symbol: string | null
  readonly minorUnits: number
}

export const CUSTOM_CURRENCY_MAX_MINOR_UNITS = 6

function validCurrencyText(value: unknown, limit: number, optional: boolean): boolean {
  if (value === null) return optional
  if (typeof value !== 'string' || value.length > limit * 2) return false
  const normalized = value.normalize('NFKC').trim()
  return normalized.length > 0 && normalized.length <= limit &&
    !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(value)
}

export function isCreateCurrencyRequest(value: unknown): value is CreateCurrencyRequest {
  return isMoneyRecord(value) &&
    hasOnlyMoneyKeys(value, ['code', 'name', 'nativeName', 'symbol', 'minorUnits']) &&
    isCurrencyCode(value.code) && value.code !== 'AFN' && value.code !== 'USD' &&
    validCurrencyText(value.name, 120, false) &&
    validCurrencyText(value.nativeName, 120, true) &&
    validCurrencyText(value.symbol, 16, true) &&
    typeof value.minorUnits === 'number' && Number.isInteger(value.minorUnits) &&
    value.minorUnits >= 0 && value.minorUnits <= CUSTOM_CURRENCY_MAX_MINOR_UNITS
}

export interface PriceListValues {
  readonly code: string
  readonly name: string
  readonly description: string | null
  readonly legalEntityId: string | null
  readonly currencyCode: string
  readonly type: PriceListType
  readonly customTypeName?: string | null
  readonly customerGroupKey: string | null
  readonly contractReference: string | null
  readonly isDefault: boolean
  readonly taxIncluded: boolean
  readonly priority: number
  readonly unitPriceScale: number
  readonly roundingMode: MoneyRoundingMode
  readonly effectiveFrom: string | null
  readonly effectiveUntil: string | null
}

export interface PriceListRecord extends PriceListValues {
  readonly id: string
  readonly tenantId: string
  readonly status: PriceListStatus
  readonly isSystemProtected: boolean
  readonly version: number
  readonly itemCount: number
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly expiredAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PriceListListRequest extends PricingPageRequest {
  readonly search?: string
  readonly status?: FilterAll<PriceListStatus>
  readonly type?: FilterAll<PriceListType>
  readonly currencyCode?: string
  readonly legalEntityId?: string | null
}
export type PriceListListResult = PricingPageResult<PriceListRecord>
export interface PriceListIdRequest {
  readonly priceListId: string
}
export interface CreatePriceListRequest extends PriceListValues {}
export interface UpdatePriceListRequest extends PriceListValues {
  readonly priceListId: string
  readonly version: number
  /** Present only after explicit confirmation of clearing old-currency prices. */
  readonly resetCurrencyItemCount?: number
}
export interface DeletePriceListRequest extends PriceListIdRequest {
  readonly version: number
  readonly itemCount: number
  readonly confirmed: true
}
export interface DeletePriceListResult {
  readonly priceListId: string
  readonly tenantId: string
  readonly deleted: true
  readonly deletedItemCount: number
}
export function isDeletePriceListRequest(value: unknown): value is DeletePriceListRequest {
  return isMoneyRecord(value) && Object.keys(value).length === 4 &&
    id(value.priceListId) && int(value.version, 1, 2_147_483_647) &&
    int(value.itemCount, 0, Number.MAX_SAFE_INTEGER) && value.confirmed === true
}
export function isDeletePriceListResult(value: unknown): value is DeletePriceListResult {
  return isMoneyRecord(value) && id(value.priceListId) && id(value.tenantId) &&
    value.deleted === true && int(value.deletedItemCount, 0, Number.MAX_SAFE_INTEGER)
}
export function isCustomPriceListTypesRequest(value: unknown): value is Record<string, never> {
  return isMoneyRecord(value) && Object.keys(value).length === 0
}
export function normalizeCustomPriceListType(value: string): string {
  return value.normalize('NFKC').trim().replace(/ +/g, ' ')
}
export function isCustomPriceListType(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 &&
    !/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
    normalizeCustomPriceListType(value).length > 0 &&
    normalizeCustomPriceListType(value).length <= 80
}
export interface ChangePriceListStatusRequest {
  readonly priceListId: string
  readonly version: number
  readonly status: PriceListStatus
  readonly reasonCode?: string | null
}

export interface PriceListItemValues {
  readonly priceListId: string
  readonly productId: string
  readonly productVariantId: string | null
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly compareAtPriceScaled: string | null
  readonly minimumAllowedPriceScaled: string | null
  readonly maximumAllowedPriceScaled: string | null
  readonly minimumQuantityScaled: string
  readonly quantityScale: number
  readonly taxIncluded: boolean
  readonly allowDiscount: boolean
  readonly requiresApprovalBelowMinimum: boolean
  readonly priority: number
  readonly sortOrder: number
  readonly sourceReference: string | null
  readonly internalNotes: string | null
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
}

export interface PriceListItemRecord extends PriceListItemValues {
  readonly id: string
  readonly tenantId: string
  readonly currencyCode: string
  readonly targetKey: string
  readonly status: PriceListItemStatus
  readonly version: number
  readonly productName: string
  readonly productCode: string
  readonly variantName: string | null
  readonly unitName: string
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly supersededAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PriceListItemListRequest extends PricingPageRequest {
  readonly priceListId: string
  readonly productId?: string
  readonly status?: FilterAll<PriceListItemStatus>
}
export type PriceListItemListResult = PricingPageResult<PriceListItemRecord>
export interface CreatePriceListItemRequest extends PriceListItemValues {}
export interface UpdatePriceListItemRequest extends PriceListItemValues {
  readonly priceListItemId: string
  readonly version: number
}
export interface ChangePriceListItemStatusRequest {
  readonly priceListId: string
  readonly priceListItemId: string
  readonly version: number
  readonly status: PriceListItemStatus
  readonly reason?: PriceChangeReason
  readonly reasonDetail?: string | null
}

export interface PriceQuoteRequest {
  readonly productId: string
  readonly productVariantId: string | null
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly currencyCode: string
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly at: string
  readonly priceListId?: string | null
  readonly legalEntityId?: string | null
  readonly type?: PriceListType
  readonly customerGroupKey?: string | null
}

export interface PriceQuoteResult {
  readonly productId: string
  readonly productVariantId: string | null
  readonly currencyCode: string
  readonly currencyMinorUnits: number
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly priceListId: string
  readonly priceListItemId: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly subtotalMinor: string
  readonly taxIncluded: boolean
  readonly roundingMode: MoneyRoundingMode
  readonly effectiveAt: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CODE = /^[A-Z][A-Z0-9_-]{1,39}$/

function id(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}
function nonEmpty(value: unknown, max: number): value is string {
  return typeof value === 'string' &&
    value.trim().length > 0 && value.length <= max
}
function nullableText(value: unknown, max: number): value is string | null {
  return value === null ||
    (typeof value === 'string' && value.length <= max)
}
function int(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) && value >= min && value <= max
}
function oneOf<const T extends string>(
  value: unknown,
  choices: readonly T[]
): value is T {
  return typeof value === 'string' && choices.some((item) => item === value)
}
function optional<T>(
  value: unknown,
  predicate: (value: unknown) => value is T
): value is T | undefined {
  return value === undefined || predicate(value)
}
function nullableId(value: unknown): value is string | null {
  return value === null || id(value)
}
function date(value: unknown): value is string {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
}
function nullableDate(value: unknown): value is string | null {
  return value === null || date(value)
}
function validPeriod(start: string | null, end: string | null): boolean {
  return start === null || end === null || Date.parse(start) < Date.parse(end)
}
function page(value: unknown): value is PricingPageRequest {
  return isMoneyRecord(value) && int(value.page, 1, 1_000_000) &&
    int(value.pageSize, 1, 100)
}
function optionalSearch(value: unknown): boolean {
  return value === undefined ||
    (typeof value === 'string' && value.length <= 120)
}
function optionalStatus<T extends string>(
  value: unknown,
  choices: readonly T[]
): boolean {
  return value === undefined || value === 'ALL' || oneOf(value, choices)
}
function priceListValues(value: unknown): value is PriceListValues {
  if (!isMoneyRecord(value)) return false
  if (
    !oneOf(value.type, PRICE_LIST_TYPES) ||
    (value.customTypeName !== undefined && value.customTypeName !== null &&
      (value.type !== 'OTHER' || !isCustomPriceListType(value.customTypeName))) ||
    !nonEmpty(value.code, 40) || !CODE.test(value.code) ||
    !nonEmpty(value.name, 160) ||
    !nullableText(value.description, 4000) ||
    !nullableId(value.legalEntityId) ||
    !isCurrencyCode(value.currencyCode) ||
    !nullableText(value.customerGroupKey, 120) ||
    !nullableText(value.contractReference, 160) ||
    typeof value.isDefault !== 'boolean' ||
    typeof value.taxIncluded !== 'boolean' ||
    !int(value.priority, -100000, 100000) ||
    !isMoneyScale(value.unitPriceScale) ||
    !isMoneyRoundingMode(value.roundingMode) ||
    !nullableDate(value.effectiveFrom) ||
    !nullableDate(value.effectiveUntil)
  ) return false
  return validPeriod(value.effectiveFrom, value.effectiveUntil)
}

function priceItemValues(value: unknown): value is PriceListItemValues {
  if (!isMoneyRecord(value)) return false
  if (
    !id(value.priceListId) || !id(value.productId) ||
    !nullableId(value.productVariantId) || !id(value.unitId) ||
    !nonEmpty(value.unitOwnerKey, 128) ||
    !isNonNegativeScaledIntegerString(value.unitPriceScaled) ||
    !isMoneyScale(value.unitPriceScale) ||
    !(value.compareAtPriceScaled === null ||
      isNonNegativeScaledIntegerString(value.compareAtPriceScaled)) ||
    !(value.minimumAllowedPriceScaled === null ||
      isNonNegativeScaledIntegerString(value.minimumAllowedPriceScaled)) ||
    !(value.maximumAllowedPriceScaled === null ||
      isNonNegativeScaledIntegerString(value.maximumAllowedPriceScaled)) ||
    !isNonNegativeScaledIntegerString(value.minimumQuantityScaled) ||
    !isMoneyScale(value.quantityScale) ||
    typeof value.taxIncluded !== 'boolean' ||
    typeof value.allowDiscount !== 'boolean' ||
    typeof value.requiresApprovalBelowMinimum !== 'boolean' ||
    !int(value.priority, -100000, 100000) ||
    !int(value.sortOrder, -100000, 100000) ||
    !nullableText(value.sourceReference, 180) ||
    !nullableText(value.internalNotes, 4000) ||
    !date(value.effectiveFrom) || !nullableDate(value.effectiveUntil)
  ) return false

  if (!validPeriod(value.effectiveFrom, value.effectiveUntil)) return false
  if (
    value.minimumAllowedPriceScaled !== null &&
    value.maximumAllowedPriceScaled !== null &&
    BigInt(value.minimumAllowedPriceScaled) >
      BigInt(value.maximumAllowedPriceScaled)
  ) return false
  return true
}

export function isCurrencyListRequest(value: unknown):
  value is CurrencyListRequest {
  return page(value) && isMoneyRecord(value) &&
    optionalSearch(value.search) &&
    optionalStatus(value.status, ['ACTIVE', 'INACTIVE', 'HISTORICAL'])
}
export function isCurrencyGetRequest(value: unknown):
  value is CurrencyGetRequest {
  return isMoneyRecord(value) && isCurrencyCode(value.currencyCode)
}
export function isPriceListListRequest(value: unknown):
  value is PriceListListRequest {
  return page(value) && isMoneyRecord(value) &&
    optionalSearch(value.search) &&
    optionalStatus(value.status, PRICE_LIST_STATUSES) &&
    optionalStatus(value.type, PRICE_LIST_TYPES) &&
    optional(value.currencyCode, isCurrencyCode) &&
    optional(value.legalEntityId, nullableId)
}
export function isPriceListIdRequest(value: unknown):
  value is PriceListIdRequest {
  return isMoneyRecord(value) && id(value.priceListId)
}
export function isCreatePriceListRequest(value: unknown):
  value is CreatePriceListRequest {
  return priceListValues(value)
}
export function isUpdatePriceListRequest(value: unknown):
  value is UpdatePriceListRequest {
  return priceListValues(value) && isMoneyRecord(value) &&
    id(value.priceListId) && int(value.version, 1, 2_147_483_647) &&
    (value.resetCurrencyItemCount === undefined || int(value.resetCurrencyItemCount, 0, Number.MAX_SAFE_INTEGER))
}
export function isChangePriceListStatusRequest(value: unknown):
  value is ChangePriceListStatusRequest {
  return isMoneyRecord(value) && id(value.priceListId) &&
    int(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, PRICE_LIST_STATUSES) &&
    optional(value.reasonCode, (v): v is string | null => nullableText(v, 120))
}
export function isPriceListItemListRequest(value: unknown):
  value is PriceListItemListRequest {
  return page(value) && isMoneyRecord(value) &&
    id(value.priceListId) && optional(value.productId, id) &&
    optionalStatus(value.status, PRICE_LIST_ITEM_STATUSES)
}
export function isCreatePriceListItemRequest(value: unknown):
  value is CreatePriceListItemRequest {
  return priceItemValues(value)
}
export function isUpdatePriceListItemRequest(value: unknown):
  value is UpdatePriceListItemRequest {
  return priceItemValues(value) && isMoneyRecord(value) &&
    id(value.priceListItemId) && int(value.version, 1, 2_147_483_647)
}
export function isChangePriceListItemStatusRequest(value: unknown):
  value is ChangePriceListItemStatusRequest {
  return isMoneyRecord(value) && id(value.priceListId) &&
    id(value.priceListItemId) && int(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, PRICE_LIST_ITEM_STATUSES) &&
    optional(value.reason, (v): v is PriceChangeReason =>
      oneOf(v, PRICE_CHANGE_REASONS)) &&
    optional(value.reasonDetail, (v): v is string | null =>
      nullableText(v, 1000))
}
export function isPriceQuoteRequest(value: unknown):
  value is PriceQuoteRequest {
  return isMoneyRecord(value) &&
    id(value.productId) && nullableId(value.productVariantId) &&
    id(value.unitId) && nonEmpty(value.unitOwnerKey, 128) &&
    isCurrencyCode(value.currencyCode) &&
    isNonNegativeScaledIntegerString(value.quantityScaled) &&
    BigInt(value.quantityScaled as string) > 0n &&
    isMoneyScale(value.quantityScale) && date(value.at) &&
    optional(value.priceListId, nullableId) &&
    optional(value.legalEntityId, nullableId) &&
    optional(value.type, (v): v is PriceListType =>
      oneOf(v, PRICE_LIST_TYPES)) &&
    optional(value.customerGroupKey, (v): v is string | null =>
      nullableText(v, 120))
}
