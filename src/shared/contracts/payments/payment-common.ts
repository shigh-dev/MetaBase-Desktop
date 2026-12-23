// src\shared\contracts\payments\payment-common.ts
export interface PaymentBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}
export interface PaymentPageRequest extends PaymentBranchScope {
  readonly page: number
  readonly pageSize: number
}
export interface PaymentPageResult<T> {
  readonly items: readonly T[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
export const PAYMENT_METHOD_TYPES = [
  'CASH', 'BANK_TRANSFER', 'BANK_DEPOSIT', 'CARD', 'MOBILE_MONEY',
  'CHEQUE', 'STORE_CREDIT', 'OTHER'
] as const
export type PaymentMethodType = typeof PAYMENT_METHOD_TYPES[number]
export const PAYMENT_METHOD_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED', 'ARCHIVED'] as const
export type PaymentMethodStatus = typeof PAYMENT_METHOD_STATUSES[number]
export const PAYMENT_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_CLEARANCE', 'POSTED',
  'FAILED', 'REVERSED', 'VOIDED', 'CANCELLED'
] as const
export type PaymentStatus = typeof PAYMENT_STATUSES[number]
export const PAYMENT_DIRECTIONS = ['RECEIPT', 'DISBURSEMENT'] as const
export type PaymentDirection = typeof PAYMENT_DIRECTIONS[number]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[A-Z][A-Z0-9_-]{1,39}$/
const MINOR = /^[1-9][0-9]{0,18}$/
const MAX_MINOR = 9223372036854775807n
export const isPaymentObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)
export function paymentKeys(v: Record<string, unknown>, required: readonly string[],
  optional: readonly string[] = []): boolean {
  return required.every(k => Object.hasOwn(v, k)) &&
    Object.keys(v).every(k => required.includes(k) || optional.includes(k))
}
export const isPaymentId = (v: unknown): v is string =>
  typeof v === 'string' && UUID.test(v)
export const isPaymentCode = (v: unknown): v is string =>
  typeof v === 'string' && CODE.test(v)
export const isPaymentText = (v: unknown, min = 2, max = 120): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max &&
  !/[\x00-\x1f\x7f]/.test(v)
export const isPaymentVersion = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0
export const isPaymentScope = (v: Record<string, unknown>): boolean =>
  isPaymentId(v.legalEntityId) && isPaymentId(v.branchId)
export const isPaymentPage = (v: Record<string, unknown>): boolean =>
  isPaymentScope(v) && typeof v.page === 'number' && Number.isSafeInteger(v.page) &&
  v.page >= 1 && v.page <= 100000 && typeof v.pageSize === 'number' &&
  Number.isSafeInteger(v.pageSize) && v.pageSize >= 1 && v.pageSize <= 100
export const isPaymentCurrency = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Z]{3}$/.test(v)
export const isPaymentMinor = (v: unknown): v is string =>
  typeof v === 'string' && MINOR.test(v) && BigInt(v) <= MAX_MINOR
export const isPaymentKey = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-zA-Z0-9._:-]{12,100}$/.test(v)

// Exact signed balances are allowed only for ledger reads and optimistic checks.
export const isPaymentSignedMinor = (v:unknown):v is string =>
  typeof v==='string' && /^(?:0|-?[1-9][0-9]{0,18})$/.test(v) && BigInt(v)>=-MAX_MINOR && BigInt(v)<=MAX_MINOR
