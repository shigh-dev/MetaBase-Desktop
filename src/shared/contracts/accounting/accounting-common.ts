// src\shared\contracts\accounting\accounting-common.ts
export interface AccountingScope { readonly legalEntityId: string }
export interface AccountingBranchScope extends AccountingScope { readonly branchId: string }
export interface AccountingPage extends AccountingScope { readonly page: number; readonly pageSize: number }
export interface AccountingPageResult<T> {
  readonly items: readonly T[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}
export const ACCOUNTING_TYPES = [
  'ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COST_OF_GOODS_SOLD',
  'EXPENSE', 'OTHER_INCOME', 'OTHER_EXPENSE'
] as const
export type AccountingAccountType = typeof ACCOUNTING_TYPES[number]
export const ACCOUNTING_BALANCES = ['DEBIT', 'CREDIT'] as const
export type AccountingBalance = typeof ACCOUNTING_BALANCES[number]
export const ACCOUNTING_CURRENCY_POLICIES = ['BASE_ONLY', 'SPECIFIC_CURRENCY', 'MULTI_CURRENCY'] as const
export type AccountingCurrencyPolicy = typeof ACCOUNTING_CURRENCY_POLICIES[number]
export const ACCOUNTING_ACCOUNT_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'] as const
export type AccountingAccountStatus = typeof ACCOUNTING_ACCOUNT_STATUSES[number]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[A-Z][A-Z0-9._-]{1,39}$/
const AMOUNT = /^(0|[1-9][0-9]{0,18})$/
export const MAX_ACCOUNTING_MINOR = 9223372036854775807n
export function accountingObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)
}
export function accountingKeys(v: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  return required.every(k => Object.hasOwn(v, k)) &&
    Object.keys(v).every(k => required.includes(k) || optional.includes(k))
}
export const accountingId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export const accountingCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v)
export const accountingText = (v: unknown, min = 2, max = 120): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max &&
  !/[\x00-\x1f\x7f]/.test(v)
export const accountingVersion = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0
export const accountingScope = (v: Record<string, unknown>): boolean => accountingId(v.legalEntityId)
export const accountingBranchScope = (v: Record<string, unknown>): boolean =>
  accountingScope(v) && accountingId(v.branchId)
export const accountingPage = (v: Record<string, unknown>): boolean =>
  accountingScope(v) && Number.isSafeInteger(v.page) && typeof v.page === 'number' &&
  v.page >= 1 && v.page <= 100000 && Number.isSafeInteger(v.pageSize) &&
  typeof v.pageSize === 'number' && v.pageSize >= 1 && v.pageSize <= 100
export const accountingCurrency = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Z]{3}$/.test(v)
export const accountingMinor = (v: unknown): v is string =>
  typeof v === 'string' && AMOUNT.test(v) && BigInt(v) <= MAX_ACCOUNTING_MINOR
export const accountingKey = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9._:-]{12,100}$/.test(v)
export function accountingIso(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)) return false
  const d = new Date(v)
  return !Number.isNaN(d.getTime()) && d.toISOString() === v
}
