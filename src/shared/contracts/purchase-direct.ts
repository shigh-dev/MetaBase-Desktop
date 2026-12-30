// src/shared/contracts/purchase-direct.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid,
  isPurchaseCurrency, isInventoryPositiveInt64 } from './purchasing-validation'
import { isCreatePurchaseOrderRequest } from './purchase-orders'
import type { CreatePurchaseOrderRequest } from './purchase-orders'
import type { PurchaseCurrency } from './purchasing-validation'

import { isInvoiceLabor } from './invoice-labor'
import type { InvoiceLabor } from './invoice-labor'

export const PURCHASE_DIRECT_METHOD = 'purchasing.direct.execute'
export const MAX_DIRECT_PURCHASE_LINES = 20

export interface DirectPurchasePayment {
  readonly mode: 'FULL' | 'PARTIAL'
  readonly amountMinor: string
  readonly confirmed: true
}
export interface DirectPurchasePaymentResult {
  readonly paymentId: string
  readonly paymentCode: string
  readonly journalCode: string
  readonly amountMinor: string
}
export interface DirectPurchaseRequest {
  readonly order: CreatePurchaseOrderRequest
  readonly confirmed: true
  readonly discountBasisPoints?: number
  readonly payment?: DirectPurchasePayment
  readonly labor?: InvoiceLabor
}
export interface DirectPurchaseResult {
  readonly legalEntityId: string
  readonly branchId: string
  readonly supplierPartyId: string
  readonly warehouseId: string
  readonly orderId: string
  readonly orderCode: string
  readonly receiptId: string
  readonly receiptCode: string
  readonly receipts?: readonly {id:string;code:string;warehouseId:string}[]
  readonly invoiceId: string
  readonly invoiceCode: string
  readonly journalCode: string
  readonly currencyCode: PurchaseCurrency
  readonly totalMinor: string
  readonly status: 'POSTED'
  readonly initialPayment?: DirectPurchasePaymentResult
}
export function isDirectPurchaseRequest(value: unknown): value is DirectPurchaseRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, ['order', 'confirmed', 'discountBasisPoints', 'payment', 'labor']) ||
    value.confirmed !== true || (Object.hasOwn(value, 'discountBasisPoints') &&
      !(typeof value.discountBasisPoints === 'number' && Number.isInteger(value.discountBasisPoints) && value.discountBasisPoints >= 0 && value.discountBasisPoints <= 9999)) || !isCreatePurchaseOrderRequest(value.order)) return false
  if (Object.hasOwn(value, 'payment') && !isDirectPurchasePayment(value.payment)) return false
  const q = value.order
  if (value.labor !== undefined && (!isInvoiceLabor(value.labor) || value.labor.currencyCode !== q.lines[0]?.currencyCode)) return false
  return isInventoryRecord(q) && hasOnlyInventoryKeys(q, ['legalEntityId', 'branchId', 'supplierPartyId', 'receivingWarehouseId',
    'description', 'idempotencyKey', 'lines']) && isInventoryUuid(q.receivingWarehouseId) &&
    q.lines.length <= MAX_DIRECT_PURCHASE_LINES && q.lines.every(l => l.currencyCode === q.lines[0].currencyCode) &&
    new Set(q.lines.map(l => [l.productId.toLowerCase(), l.productVariantId?.toLowerCase() ?? '', l.unitId.toLowerCase(),l.warehouseId??q.receivingWarehouseId].join(':'))).size === q.lines.length
}
export function isDirectPurchasePayment(value: unknown): value is DirectPurchasePayment {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['mode', 'amountMinor', 'confirmed']) &&
    (value.mode === 'FULL' || value.mode === 'PARTIAL') && isInventoryPositiveInt64(value.amountMinor) && value.confirmed === true
}
export function matchesDirectPurchasePaymentTotal(payment: DirectPurchasePayment, totalMinor: string): boolean {
  if (!isDirectPurchasePayment(payment) || !isInventoryPositiveInt64(totalMinor)) return false
  const amount = BigInt(payment.amountMinor), total = BigInt(totalMinor)
  return payment.mode === 'FULL' ? amount === total : amount < total
}
function matchingPayment(value: unknown, payment: DirectPurchasePayment | undefined, total: string): boolean {
  if (!payment) return value === undefined
  return matchesDirectPurchasePaymentTotal(payment, total) && isInventoryRecord(value) &&
    isInventoryUuid(value.paymentId) && typeof value.paymentCode === 'string' && /^PP-\d{6,12}$/.test(value.paymentCode) &&
    typeof value.journalCode === 'string' && /^PPJ-\d{6,12}$/.test(value.journalCode) && value.amountMinor === payment.amountMinor
}
export function isMatchingDirectPurchase(value: unknown, q: DirectPurchaseRequest): value is DirectPurchaseResult {
  return isInventoryRecord(value) && value.legalEntityId === q.order.legalEntityId &&
    value.branchId === q.order.branchId && value.supplierPartyId === q.order.supplierPartyId &&
    value.warehouseId === q.order.receivingWarehouseId && value.status === 'POSTED' &&
    (value.receipts===undefined||(Array.isArray(value.receipts)&&value.receipts.length>0&&value.receipts.every(r=>isInventoryRecord(r)&&isInventoryUuid(r.id)&&isInventoryUuid(r.warehouseId)&&typeof r.code==='string'&&/^GR-\d{6,12}$/.test(r.code))&&value.receipts.some(r=>r.id===value.receiptId&&r.code===value.receiptCode))) &&
    isInventoryUuid(value.orderId) && isInventoryUuid(value.receiptId) && isInventoryUuid(value.invoiceId) &&
    new Set([value.orderId, value.receiptId, value.invoiceId]).size === 3 &&
    typeof value.orderCode === 'string' && /^PO-\d{6,12}$/.test(value.orderCode) &&
    typeof value.receiptCode === 'string' && /^GR-\d{6,12}$/.test(value.receiptCode) &&
    typeof value.invoiceCode === 'string' && /^PI-\d{6,12}$/.test(value.invoiceCode) &&
    typeof value.journalCode === 'string' && /^PIJ-\d{6,12}$/.test(value.journalCode) &&
    isPurchaseCurrency(value.currencyCode) && value.currencyCode === q.order.lines[0].currencyCode &&
    isInventoryPositiveInt64(value.totalMinor) && matchingPayment(value.initialPayment, q.payment, value.totalMinor)
}

export const PURCHASE_DIRECT_CASH_METHOD = 'purchasing.direct.cash'
export interface DirectPurchaseCashRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly currencyCode: PurchaseCurrency
}
export type DirectPurchaseCashResult = DirectPurchaseCashRequest & (
  { readonly status: 'READY'; readonly amountMinor: string } |
  { readonly status: 'UNAVAILABLE'; readonly amountMinor: null })
export function isDirectPurchaseCashRequest(value: unknown): value is DirectPurchaseCashRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,['legalEntityId','branchId','currencyCode']) &&
    isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) && isPurchaseCurrency(value.currencyCode)
}
export function isMatchingDirectPurchaseCash(value: unknown, request: DirectPurchaseCashRequest): value is DirectPurchaseCashResult {
  return isInventoryRecord(value) && value.legalEntityId===request.legalEntityId && value.branchId===request.branchId &&
    value.currencyCode===request.currencyCode && (value.status==='UNAVAILABLE'&&value.amountMinor===null ||
      value.status==='READY'&&typeof value.amountMinor==='string'&&/^-?(0|[1-9][0-9]{0,23})$/.test(value.amountMinor))
}
