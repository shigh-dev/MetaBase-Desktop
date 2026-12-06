// src/shared/contracts/sales/sales-returns/sales-return-sources.ts
import {
  hasExactInventoryKeys, isInventoryBranchScope, isInventoryInteger,
  isInventoryRecord, isInventoryText, isInventoryUuid, isInventoryUnsignedInt64,
  isInventoryScale, isInventoryTimestamp
} from '../../inventory-validation'

export const SALES_RETURN_SOURCE_METHODS = {
  LIST: 'sales-returns.sources.list', GET: 'sales-returns.sources.get'
} as const

export interface ReturnBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface SalesReturnSourceQuery extends ReturnBranchScope {
  readonly search: string
  readonly page: number
  readonly pageSize: number
}

export interface SalesReturnSourceId extends ReturnBranchScope {
  readonly invoiceId: string
}

export interface SalesReturnSourceOption {
  readonly id: string
  readonly invoiceCode: string
  readonly customerName: string
  readonly postedAt: string
}

export interface SalesReturnSourceLine {
  readonly id: string
  readonly productName: string
  readonly unitName: string
  readonly quantityScale: number
  readonly remainingQuantityScaled: string
}

export interface SalesReturnSourcePage extends ReturnBranchScope {
  readonly items: readonly SalesReturnSourceOption[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export interface SalesReturnSourceDetail extends ReturnBranchScope, SalesReturnSourceOption {
  readonly lines: readonly SalesReturnSourceLine[]
}

export function isSalesReturnSourceQuery(value: unknown): value is SalesReturnSourceQuery {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'search', 'page', 'pageSize']) &&
    isInventoryBranchScope(value) && isInventoryText(value.search, 100) &&
    isInventoryInteger(value.page, 1, 100000) &&
    isInventoryInteger(value.pageSize, 1, 25)
}

export function isSalesReturnSourceId(value: unknown): value is SalesReturnSourceId {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'invoiceId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId)
}

function isSourceOption(value: unknown): value is SalesReturnSourceOption {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['id', 'invoiceCode', 'customerName', 'postedAt']) &&
    isInventoryUuid(value.id) && typeof value.invoiceCode === 'string' &&
    value.invoiceCode.length > 0 && typeof value.customerName === 'string' &&
    isInventoryTimestamp(value.postedAt)
}

function isSourceLine(value: unknown): value is SalesReturnSourceLine {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['id', 'productName', 'unitName',
      'quantityScale', 'remainingQuantityScaled']) &&
    isInventoryUuid(value.id) && typeof value.productName === 'string' &&
    typeof value.unitName === 'string' && isInventoryScale(value.quantityScale) &&
    isInventoryUnsignedInt64(value.remainingQuantityScaled)
}

export function isMatchingReturnSourcePage(
  value: unknown, query: SalesReturnSourceQuery
): value is SalesReturnSourcePage {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'items', 'page',
      'pageSize', 'total']) &&
    value.legalEntityId === query.legalEntityId && value.branchId === query.branchId &&
    value.page === query.page && value.pageSize === query.pageSize &&
    isInventoryInteger(value.total, 0, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(value.items) && value.items.length <= query.pageSize &&
    value.items.every(isSourceOption) &&
    new Set(value.items.map(row => row.id)).size === value.items.length
}

export function isMatchingReturnSourceDetail(
  value: unknown, query: SalesReturnSourceId
): value is SalesReturnSourceDetail {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'id', 'invoiceCode',
      'customerName', 'postedAt', 'lines']) &&
    value.legalEntityId === query.legalEntityId && value.branchId === query.branchId &&
    value.id === query.invoiceId && isInventoryUuid(value.id) &&
    typeof value.invoiceCode === 'string' && value.invoiceCode.length > 0 &&
    typeof value.customerName === 'string' && isInventoryTimestamp(value.postedAt) &&
    Array.isArray(value.lines) && value.lines.length > 0 && value.lines.length <= 100 &&
    value.lines.every(isSourceLine) &&
    new Set(value.lines.map(row => row.id)).size === value.lines.length
}

export function remainingReturnQuantity(
  original: bigint, recorded: bigint, posted: bigint, pending: bigint
): bigint {
  if (original <= 0n || recorded < 0n || posted < 0n || pending < 0n)
    throw new RangeError('INVALID_RETURN_QUANTITY')
  const accounted = recorded > posted ? recorded : posted
  const remaining = original - accounted - pending
  if (remaining < 0n) throw new RangeError('INVALID_RETURN_QUANTITY')
  return remaining
}

export function parseReturnQuantity(value: string, scale: number): string | null {
  if (typeof value !== 'string' || !isInventoryScale(scale)) return null
  const normalized = value.trim()
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace('٫', '.')
  if (!/^\d{1,19}(?:\.\d{1,18})?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  if (fraction.length > scale) return null
  const result = BigInt(whole + fraction.padEnd(scale, '0')).toString()
  return isInventoryUnsignedInt64(result) && result !== '0' ? result : null
}
