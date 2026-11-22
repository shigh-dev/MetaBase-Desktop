// src\shared\contracts\pos\pos-checkout.ts
import type { PosSessionIdRequest } from './pos-sessions'
import { isSalesOrderLineDraft } from '../sales/sales-orders'
import type { SalesOrderLineDraft } from '../sales/sales-orders'

export const POS_CHECKOUT_METHODS = {
  PREVIEW: 'pos.checkout.preview', CREATE_DRAFT: 'pos.checkout.create-draft',
  LIST: 'pos.checkout.list'
} as const
export interface PosCheckoutLine extends Omit<SalesOrderLineDraft, 'currencyCode' | 'priceListId'> {}
export interface PosCheckoutPreviewRequest extends PosSessionIdRequest {
  readonly customerPartyId: string
  readonly lines: readonly PosCheckoutLine[]
}
export interface PosCheckoutCreateRequest extends PosCheckoutPreviewRequest {
  readonly invoiceCode: string
  readonly idempotencyKey: string
}
export interface PosCheckoutListRequest extends PosSessionIdRequest {
  readonly page: number
  readonly pageSize: number
}
export interface PosCheckoutLinePreview {
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly currencyCode: string
  readonly orderedQuantityScaled: string
  readonly orderedBaseQuantityScaled: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly priceListItemId: string
}
export interface PosCheckoutPreview {
  readonly posSessionId: string
  readonly currencyCode: 'AFN' | 'USD'
  readonly warehouseId: string
  readonly lines: readonly PosCheckoutLinePreview[]
  readonly grossAmountMinor: string
  readonly taxFinalized: false
  readonly paymentSettlementEnabled: false
  readonly stockPostingEnabled: false
  readonly blockers: readonly string[]
}
export interface PosCheckoutDraftResult {
  readonly invoiceId: string
  readonly invoiceCode: string
  readonly posSessionId: string
  readonly status: 'DRAFT'
  readonly version: number
  readonly amountMinor: string
  readonly currencyCode: 'AFN' | 'USD'
  readonly taxFinalized: false
  readonly paymentSettlementEnabled: false
}
export interface PosCheckoutListResult {
  readonly items: readonly PosCheckoutDraftResult[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const keys = (v: Record<string, unknown>, required: readonly string[]) =>
  Object.keys(v).length === required.length && required.every(k => Object.prototype.hasOwnProperty.call(v, k))
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const code = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Z][A-Z0-9_-]{1,39}$/.test(v)
const key = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{11,95}$/.test(v)
const scope = (v: Record<string, unknown>) =>
  uuid(v.legalEntityId) && uuid(v.branchId) && uuid(v.posSessionId)
function lines(v: unknown): v is readonly PosCheckoutLine[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 100) return false
  const unique = new Set<string>()
  for (const item of v) {
    if (!object(item) || !keys(item, [
      'lineKey', 'productId', 'productVariantId', 'unitId',
      'orderedQuantityScaled', 'quantityScale', 'baseQuantityScale',
      'conversionNumerator', 'conversionDenominator'
    ]) || !isSalesOrderLineDraft({ ...item, currencyCode: 'AFN' }) ||
      typeof item.lineKey !== 'string' || unique.has(item.lineKey)) return false
    unique.add(item.lineKey)
  }
  return true
}
export function isPosCheckoutPreviewRequest(v: unknown): v is PosCheckoutPreviewRequest {
  return object(v) && keys(v, ['legalEntityId', 'branchId', 'posSessionId',
    'customerPartyId', 'lines']) && scope(v) && uuid(v.customerPartyId) && lines(v.lines)
}
export function isPosCheckoutCreateRequest(v: unknown): v is PosCheckoutCreateRequest {
  return object(v) && keys(v, ['legalEntityId', 'branchId', 'posSessionId',
    'customerPartyId', 'lines', 'invoiceCode', 'idempotencyKey']) &&
    isPosCheckoutPreviewRequest({ legalEntityId: v.legalEntityId, branchId: v.branchId,
      posSessionId: v.posSessionId, customerPartyId: v.customerPartyId, lines: v.lines }) &&
    code(v.invoiceCode) && key(v.idempotencyKey)
}
export function isPosCheckoutListRequest(v: unknown): v is PosCheckoutListRequest {
  return object(v) && keys(v, ['legalEntityId', 'branchId', 'posSessionId',
    'page', 'pageSize']) && scope(v) && Number.isSafeInteger(v.page) &&
    Number(v.page) >= 1 && Number(v.page) <= 100000 &&
    Number.isSafeInteger(v.pageSize) && Number(v.pageSize) >= 1 && Number(v.pageSize) <= 100
}
