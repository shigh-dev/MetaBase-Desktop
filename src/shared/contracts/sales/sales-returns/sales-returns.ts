// src/shared/contracts/sales/sales-returns/sales-returns.ts
export const SALES_RETURN_METHODS = {
  LIST: 'sales-returns.drafts.list', GET: 'sales-returns.drafts.get',
  CREATE: 'sales-returns.drafts.create'
} as const
export const SALES_RETURN_REASONS = [
  'DAMAGED', 'DEFECTIVE', 'EXPIRED', 'WRONG_PRODUCT', 'WRONG_QUANTITY',
  'CUSTOMER_DISSATISFACTION', 'WARRANTY', 'PRICE_CORRECTION', 'AGREEMENT', 'OTHER'
] as const
export type SalesReturnReasonCode = typeof SALES_RETURN_REASONS[number]
export interface SalesReturnLineDraftInput {
  readonly originalSalesInvoiceLineId: string
  readonly returnedQuantityScaled: string
}
export interface SalesReturnCreateRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly originalSalesInvoiceId: string
  readonly returnCode?: string
  readonly reason: SalesReturnReasonCode
  readonly idempotencyKey: string
  readonly lines: readonly SalesReturnLineDraftInput[]
}
export interface SalesReturnIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly salesReturnId: string
}
export interface SalesReturnListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly originalSalesInvoiceId?: string
}
export interface SalesReturnDraftLine {
  readonly id: string
  readonly originalSalesInvoiceLineId: string
  readonly productId: string
  readonly productVariantId: string
  readonly currencyCode: string
  readonly returnedQuantityScaled: string
  readonly returnedBaseQuantityScaled: string
  readonly grossAmountMinor: string
  readonly discountMinor: string
  readonly taxableAmountMinor: string
  readonly taxMinor: string
  readonly lineTotalMinor: string
  readonly disposition: 'QUARANTINE' | 'RESTOCK'
  readonly productName: string
  readonly unitName: string
  readonly quantityScale: number
  readonly inspected: boolean
}
export interface SalesReturnDraftRecord {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly originalSalesInvoiceId: string
  readonly returnCode: string
  readonly status: 'DRAFT' | 'POSTED'
  readonly customerName: string
  readonly reason: SalesReturnReasonCode
  readonly version: number
  readonly expectedLineCount: number
  readonly currencyCode: 'AFN' | 'USD'
  readonly grossAmountMinor: string
  readonly taxAmountMinor: string
  readonly totalAmountMinor: string
  readonly lines: readonly SalesReturnDraftLine[]
  readonly stockPostingEnabled: false
  readonly refundPostingEnabled: false
  readonly taxReviewRequired: boolean
  readonly approvalRequired: boolean
}
export interface SalesReturnDraftListResult {
  readonly items: readonly Omit<SalesReturnDraftRecord, 'lines'>[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const exact = (v: Record<string, unknown>, fields: readonly string[], optional: readonly string[] = []) =>
  fields.every(k => Object.prototype.hasOwnProperty.call(v, k)) &&
  Object.keys(v).every(k => fields.includes(k) || optional.includes(k))
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const scope = (v: Record<string, unknown>) => uuid(v.legalEntityId) && uuid(v.branchId)
const positive = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n
export function isSalesReturnCreateRequest(v: unknown): v is SalesReturnCreateRequest {
  if (!obj(v) || !exact(v, ['legalEntityId', 'branchId', 'originalSalesInvoiceId',
    'reason', 'idempotencyKey', 'lines'], ['returnCode']) || !scope(v) ||
    !uuid(v.originalSalesInvoiceId) || (v.returnCode !== undefined && (typeof v.returnCode !== 'string' ||
    !/^[A-Z][A-Z0-9_-]{1,39}$/.test(v.returnCode))) ||
    !SALES_RETURN_REASONS.some(r => r === v.reason) ||
    typeof v.idempotencyKey !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{11,95}$/.test(v.idempotencyKey) ||
    !Array.isArray(v.lines) || v.lines.length < 1 || v.lines.length > 100) return false
  const seen = new Set<string>()
  for (const line of v.lines) {
    if (!obj(line) || !exact(line, ['originalSalesInvoiceLineId', 'returnedQuantityScaled']) ||
      !uuid(line.originalSalesInvoiceLineId) || !positive(line.returnedQuantityScaled) ||
      seen.has(line.originalSalesInvoiceLineId as string)) return false
    seen.add(line.originalSalesInvoiceLineId as string)
  }
  return true
}
export function isSalesReturnIdRequest(v: unknown): v is SalesReturnIdRequest {
  return obj(v) && exact(v, ['legalEntityId', 'branchId', 'salesReturnId']) &&
    scope(v) && uuid(v.salesReturnId)
}
export function isSalesReturnListRequest(v: unknown): v is SalesReturnListRequest {
  return obj(v) && exact(v, ['legalEntityId', 'branchId', 'page', 'pageSize'],
    ['originalSalesInvoiceId']) && scope(v) && Number.isSafeInteger(v.page) &&
    Number(v.page) >= 1 && Number(v.page) <= 100000 &&
    Number.isSafeInteger(v.pageSize) && Number(v.pageSize) >= 1 && Number(v.pageSize) <= 100 &&
    (v.originalSalesInvoiceId === undefined || uuid(v.originalSalesInvoiceId))
}
