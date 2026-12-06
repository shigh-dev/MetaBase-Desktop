// src/shared/contracts/sales/sales-register.ts
import {
  hasExactInventoryKeys, hasOnlyInventoryKeys, isInventoryBranchScope,
  isInventoryInteger, isInventoryRecord, isInventoryText,
  isInventoryUnsignedInt64, isInventoryUuid
} from '../inventory-validation'

export const SALES_REGISTER_METHODS = { LIST: 'sales.register.list' } as const

export interface SalesRegisterQuery {
  readonly legalEntityId: string
  readonly branchId: string
  readonly search: string
  readonly from: string
  readonly to: string
  readonly page: number
  readonly pageSize: number
}

export interface SalesRegisterRow {
  readonly id: string
  readonly invoiceCode: string
  readonly customerName: string
  readonly postedAt: string
  readonly currencyCode: 'AFN' | 'USD' | null
  readonly minorUnits: number | null
  readonly verified: boolean
  readonly revenueMinor: string | null
  readonly costMinor: string | null
  readonly netRevenueMinor: string | null
  readonly netCostMinor: string | null
  readonly returnCount: number
  readonly postedReturnCount: number
}

export interface SalesRegisterPage {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly items: readonly SalesRegisterRow[]
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value
}

export function isSalesRegisterQuery(value: unknown): value is SalesRegisterQuery {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'search', 'from', 'to', 'page', 'pageSize']) &&
    isInventoryBranchScope(value) && isInventoryText(value.search, 100) &&
    (value.from === '' || isDate(value.from)) &&
    (value.to === '' || isDate(value.to)) &&
    (!value.from || !value.to || value.from <= value.to) &&
    isInventoryInteger(value.page, 1, 100000) &&
    isInventoryInteger(value.pageSize, 1, 25)
}

function isSalesRegisterRow(value: unknown): value is SalesRegisterRow {
  if (!isInventoryRecord(value) ||
    !hasOnlyInventoryKeys(value, [
      'id', 'invoiceCode', 'customerName', 'postedAt', 'currencyCode', 'minorUnits',
      'verified', 'revenueMinor', 'costMinor', 'netRevenueMinor', 'netCostMinor',
      'returnCount', 'postedReturnCount'
    ]) || !isInventoryUuid(value.id) || typeof value.invoiceCode !== 'string' ||
    typeof value.customerName !== 'string' || !isTimestamp(value.postedAt) ||
    typeof value.verified !== 'boolean' ||
    !isInventoryInteger(value.returnCount, 0, Number.MAX_SAFE_INTEGER) ||
    !isInventoryInteger(value.postedReturnCount, 0, value.returnCount)) return false
  if (!value.verified) {
    return value.currencyCode === null && value.minorUnits === null &&
      value.revenueMinor === null && value.costMinor === null &&
      value.netRevenueMinor === null && value.netCostMinor === null
  }
  if ((value.currencyCode !== 'AFN' && value.currencyCode !== 'USD') ||
    !isInventoryInteger(value.minorUnits, 0, 6) ||
    !isInventoryUnsignedInt64(value.revenueMinor) ||
    !isInventoryUnsignedInt64(value.costMinor) ||
    !isInventoryUnsignedInt64(value.netRevenueMinor) ||
    !isInventoryUnsignedInt64(value.netCostMinor)) return false
  return BigInt(value.netRevenueMinor) <= BigInt(value.revenueMinor) &&
    BigInt(value.netCostMinor) <= BigInt(value.costMinor)
}

export function isMatchingSalesRegisterPage(value: unknown, query: SalesRegisterQuery): value is SalesRegisterPage {
  if (!isInventoryRecord(value) ||
    !hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'page', 'pageSize', 'total', 'items']) ||
    value.legalEntityId !== query.legalEntityId || value.branchId !== query.branchId ||
    value.page !== query.page || value.pageSize !== query.pageSize ||
    !isInventoryInteger(value.total, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(value.items)) return false
  const expectedLength = Math.min(query.pageSize, Math.max(0, value.total - (query.page - 1) * query.pageSize))
  return value.items.length === expectedLength && value.items.every(isSalesRegisterRow) &&
    new Set(value.items.map((row: SalesRegisterRow) => row.id)).size === value.items.length
}

export function sumVerifiedSalesRegisterPage(
  items: readonly SalesRegisterRow[]
): readonly {
  currencyCode: 'AFN' | 'USD'
  minorUnits: number
  revenueMinor: bigint
  costMinor: bigint
  netRevenueMinor: bigint
  netCostMinor: bigint
  count: number
}[] {
  type Total = {
    currencyCode: 'AFN' | 'USD'
    minorUnits: number
    revenueMinor: bigint
    costMinor: bigint
    netRevenueMinor: bigint
    netCostMinor: bigint
    count: number
  }
  const sums = new Map<string, Total>()
  for (const row of items) {
    if (!row.verified) continue
    if (!isSalesRegisterRow(row) || row.currencyCode === null || row.minorUnits === null ||
      row.revenueMinor === null || row.costMinor === null ||
      row.netRevenueMinor === null || row.netCostMinor === null) throw new RangeError('INVALID_REGISTER_ROW')
    const key = `${row.currencyCode}:${row.minorUnits}`
    const total = sums.get(key) ?? {
      currencyCode: row.currencyCode, minorUnits: row.minorUnits,
      revenueMinor: 0n, costMinor: 0n, netRevenueMinor: 0n, netCostMinor: 0n, count: 0
    }
    total.revenueMinor += BigInt(row.revenueMinor)
    total.costMinor += BigInt(row.costMinor)
    total.netRevenueMinor += BigInt(row.netRevenueMinor)
    total.netCostMinor += BigInt(row.netCostMinor)
    total.count += 1
    sums.set(key, total)
  }
  return [...sums.values()]
}
