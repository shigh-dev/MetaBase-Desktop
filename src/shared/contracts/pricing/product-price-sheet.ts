// src/shared/contracts/pricing/product-price-sheet.ts

import {
  hasExactInventoryKeys, isInventoryBranchScope, isInventoryInteger, isInventoryNullableText,
  isInventoryPage, isInventoryRecord, isInventoryScale, isInventoryText, isInventoryTimestamp,
  isInventoryUnsignedInt64, isInventoryUuid
} from '../inventory-validation'
import type { InventoryBranchScope, InventoryPagedResult } from '../inventory-validation'
import { isCurrencyCode, isMoneyScale } from '../money'

export const PRICE_SHEET_METHODS = {
  LISTS: 'pricing.sheet.lists',
  READ: 'pricing.sheet.read',
  PRINT: 'pricing.sheet.print'
} as const
export const PRICE_SHEET_PAGE_SIZE = 25
export const PRICE_SHEET_LIST_PAGE_SIZE = 20
export const PRICE_SHEET_REFERENCE_LIMIT = 200
export const PRICE_SHEET_PRINT_LIMIT = 1000

export interface PriceSheetOptionsRequest extends InventoryBranchScope {
  readonly kind: 'SALE' | 'PURCHASE'
  readonly currencyCode: string | null
  readonly search: string
  readonly page: number
  readonly pageSize: number
}

export interface PriceSheetRequest extends InventoryBranchScope {
  readonly saleListId: string
  readonly purchaseListId: string | null
  readonly search: string
  readonly category: string
  readonly page: number
  readonly pageSize: number
}

export interface PriceSheetList {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly type: 'RETAIL' | 'WHOLESALE' | 'PURCHASE_REFERENCE'
  readonly currencyCode: string
  readonly legalEntityId: string | null
}

export type SheetPrice =
  | { readonly state: 'CURRENT'; readonly amount: string; readonly scale: number; readonly unit: string; readonly taxIncluded: boolean }
  | { readonly state: 'MISSING' | 'VARIANTS' | 'REVIEW' | 'NOT_APPLICABLE'; readonly amount: null; readonly scale: null; readonly unit: null; readonly taxIncluded: null }

export type SheetStock =
  | { readonly state: 'CURRENT'; readonly amount: string; readonly scale: number }
  | { readonly state: 'UNREGISTERED' | 'REVIEW' | 'NOT_TRACKED'; readonly amount: null; readonly scale: null }

export interface PriceSheetRow {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly category: string | null
  readonly model: string | null
  readonly stockUnit: string | null
  readonly stock: SheetStock
  readonly sale: SheetPrice
  readonly purchase: SheetPrice | null
}

interface SheetScope extends InventoryBranchScope {
  readonly tenantId: string
  readonly asOf: string
  readonly refreshAt: string | null
}

export type PriceSheetOptionsResult = SheetScope & InventoryPagedResult<PriceSheetList>
export interface PriceSheetResult extends SheetScope, InventoryPagedResult<PriceSheetRow> {
  readonly saleList: PriceSheetList
  readonly purchaseList: PriceSheetList | null
}

export function isPriceSheetOptionsRequest(value: unknown): value is PriceSheetOptionsRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'kind', 'currencyCode', 'search', 'page', 'pageSize']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) && value.pageSize <= PRICE_SHEET_LIST_PAGE_SIZE &&
    (value.kind === 'SALE' || value.kind === 'PURCHASE') && (value.currencyCode === null || isCurrencyCode(value.currencyCode)) &&
    isInventoryText(value.search, 120)
}

export function isPriceSheetRequest(value: unknown): value is PriceSheetRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'saleListId', 'purchaseListId', 'search', 'category', 'page', 'pageSize']) &&
    isInventoryBranchScope(value) && isInventoryPage(value) && value.pageSize <= PRICE_SHEET_PAGE_SIZE &&
    isInventoryUuid(value.saleListId) && (value.purchaseListId === null || (isInventoryUuid(value.purchaseListId) && value.purchaseListId !== value.saleListId)) &&
    isInventoryText(value.search, 120) && isInventoryText(value.category, 120)
}

function validList(value: unknown, entity: string, kind: 'SALE' | 'PURCHASE'): value is PriceSheetList {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['id', 'code', 'name', 'type', 'currencyCode', 'legalEntityId']) &&
    isInventoryUuid(value.id) && isInventoryText(value.code, 64, true) && isInventoryText(value.name, 300, true) &&
    (value.legalEntityId === null || value.legalEntityId === entity) && isCurrencyCode(value.currencyCode) &&
    (kind === 'PURCHASE' ? value.type === 'PURCHASE_REFERENCE' : value.type === 'RETAIL' || value.type === 'WHOLESALE')
}

function validPrice(value: unknown): value is SheetPrice {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['state', 'amount', 'scale', 'unit', 'taxIncluded']) &&
    (value.state === 'CURRENT' ? isInventoryUnsignedInt64(value.amount) && isMoneyScale(value.scale) &&
      isInventoryText(value.unit, 300, true) && typeof value.taxIncluded === 'boolean' :
      ['MISSING', 'VARIANTS', 'REVIEW', 'NOT_APPLICABLE'].some(state => state === value.state) &&
      value.amount === null && value.scale === null && value.unit === null && value.taxIncluded === null)
}

function validStock(value: unknown): value is SheetStock {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['state', 'amount', 'scale']) &&
    (value.state === 'CURRENT' ? isInventoryUnsignedInt64(value.amount) && isInventoryScale(value.scale) :
      ['UNREGISTERED', 'REVIEW', 'NOT_TRACKED'].some(state => state === value.state) && value.amount === null && value.scale === null)
}

function pageMatches(value: Record<string, unknown>, request: InventoryBranchScope & { page: number; pageSize: number }, tenantId: string): boolean {
  return value.tenantId === tenantId && isInventoryUuid(tenantId) && value.legalEntityId === request.legalEntityId && value.branchId === request.branchId &&
    isInventoryTimestamp(value.asOf) && (value.refreshAt === null || (isInventoryTimestamp(value.refreshAt) && Date.parse(value.refreshAt) > Date.parse(value.asOf))) && value.page === request.page && value.pageSize === request.pageSize &&
    isInventoryInteger(value.total, 0, Number.MAX_SAFE_INTEGER) && value.totalPages === Math.ceil(value.total / request.pageSize) &&
    Array.isArray(value.items) && value.items.length === Math.max(0, Math.min(request.pageSize, value.total - (request.page - 1) * request.pageSize))
}

export function isPriceSheetOptionsResult(value: unknown, request: PriceSheetOptionsRequest, tenantId: string): value is PriceSheetOptionsResult {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, ['tenantId', 'legalEntityId', 'branchId', 'asOf', 'refreshAt', 'page', 'pageSize', 'total', 'totalPages', 'items']) || !pageMatches(value, request, tenantId) || !Array.isArray(value.items)) return false
  const ids = new Set<string>()
  return value.items.every((row: unknown) => {
    if (!validList(row, request.legalEntityId, request.kind) || (request.currencyCode !== null && row.currencyCode !== request.currencyCode) || ids.has(row.id)) return false
    ids.add(row.id)
    return true
  })
}

export function isPriceSheetResult(value: unknown, request: PriceSheetRequest, tenantId: string): value is PriceSheetResult {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, ['tenantId', 'legalEntityId', 'branchId', 'asOf', 'refreshAt', 'page', 'pageSize', 'total', 'totalPages', 'items', 'saleList', 'purchaseList']) || !pageMatches(value, request, tenantId) || !Array.isArray(value.items) ||
    !validList(value.saleList, request.legalEntityId, 'SALE') || value.saleList.id !== request.saleListId) return false
  if (request.purchaseListId === null ? value.purchaseList !== null :
    !validList(value.purchaseList, request.legalEntityId, 'PURCHASE') || value.purchaseList.id !== request.purchaseListId || value.purchaseList.currencyCode !== value.saleList.currencyCode) return false
  const ids = new Set<string>()
  return value.items.every((row: unknown) => {
    if (!isInventoryRecord(row) || !hasExactInventoryKeys(row, ['id', 'code', 'name', 'category', 'model', 'stockUnit', 'stock', 'sale', 'purchase']) ||
      !isInventoryUuid(row.id) || ids.has(row.id) || !isInventoryText(row.code, 64, true) || !isInventoryText(row.name, 300, true) ||
      !isInventoryNullableText(row.category, 300) || !isInventoryNullableText(row.model, 160) || !isInventoryNullableText(row.stockUnit, 300) ||
      !validStock(row.stock) || (row.stock.state === 'CURRENT' && !row.stockUnit) || !validPrice(row.sale) ||
      (request.purchaseListId === null ? row.purchase !== null : !validPrice(row.purchase))) return false
    ids.add(row.id)
    return true
  })
}

export function formatSheetAmount(amount: string, scale: number): string {
  if (!isInventoryUnsignedInt64(amount) || !isInventoryScale(scale)) return '—'
  const digits = amount.padStart(scale + 1, '0')
  const whole = scale ? digits.slice(0, -scale) : digits
  const fraction = scale ? digits.slice(-scale).replace(/0+$/, '') : ''
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '')
}

export type PriceSheetPrintLocale = 'fa' | 'ps' | 'en'
export interface PriceSheetPrintRequest extends Omit<PriceSheetRequest, 'page' | 'pageSize'> {
  readonly locale: PriceSheetPrintLocale
}
export type PriceSheetPrintResult = { readonly status: 'SUBMITTED' | 'CANCELLED' | 'LIMIT' | 'EMPTY' | 'FAILED' | 'SIZE_LIMIT'; readonly count: number }
export function isPriceSheetPrintRequest(value: unknown): value is PriceSheetPrintRequest {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'saleListId', 'purchaseListId', 'search', 'category', 'locale']) ||
    (value.locale !== 'fa' && value.locale !== 'ps' && value.locale !== 'en')) return false
  return isPriceSheetRequest({ legalEntityId: value.legalEntityId, branchId: value.branchId, saleListId: value.saleListId, purchaseListId: value.purchaseListId, search: value.search, category: value.category, page: 1, pageSize: PRICE_SHEET_PAGE_SIZE })
}
export function isPriceSheetPrintResult(value: unknown): value is PriceSheetPrintResult {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['status', 'count']) &&
    (value.status === 'LIMIT' ? isInventoryInteger(value.count, PRICE_SHEET_PRINT_LIMIT + 1, Number.MAX_SAFE_INTEGER) :
      value.status === 'EMPTY' ? value.count === 0 :
      (value.status === 'SUBMITTED' || value.status === 'CANCELLED' || value.status === 'FAILED' || value.status === 'SIZE_LIMIT') && isInventoryInteger(value.count, 1, PRICE_SHEET_PRINT_LIMIT))
}
