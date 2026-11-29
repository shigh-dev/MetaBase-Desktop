// src/shared/contracts/sales/sales-direct.ts
import { hasExactInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryPositiveInt64 } from '../inventory-validation'
import { isCreateSalesOrderRequest } from './sales-orders'
import type { CreateSalesOrderRequest } from './sales-orders'
import { isSalesCurrency } from './sales-validation'
import type { SalesCurrency } from './sales-validation'
export const SALES_DIRECT_METHODS = { EXECUTE: 'sales.direct.execute' } as const
export type DirectSaleMode = 'CREDIT' | 'PARTIAL' | 'FULL'
export interface DirectSaleRequest {
  readonly order: CreateSalesOrderRequest
  readonly currencyCode: SalesCurrency
  readonly expectedTotalMinor: string
  readonly receivedMinor: string
  readonly mode: DirectSaleMode
  readonly confirmed: true
  readonly allowSetup: boolean
}
export interface DirectSaleResult {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
  readonly orderCode: string
  readonly deliveryId: string
  readonly deliveryCode: string
  readonly invoiceId: string
  readonly invoiceCode: string
  readonly journalCode: string
  readonly receiptCode: string | null
  readonly receiptJournalCode: string | null
  readonly currencyCode: SalesCurrency
  readonly totalMinor: string
  readonly receivedMinor: string
  readonly outstandingMinor: string
  readonly idempotencyKey: string
}
export function isDirectSaleRequest(v: unknown): v is DirectSaleRequest {
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,['order','currencyCode','expectedTotalMinor','receivedMinor','mode','confirmed','allowSetup']) ||
    !isCreateSalesOrderRequest(v.order) || v.order.orderCode !== undefined || v.order.orderDate !== undefined || v.order.requestedDeliveryAt !== undefined || v.order.allowPartialDelivery !== false ||
    !isInventoryUuid(v.order.idempotencyKey) || v.order.lines.length > 50 || !isSalesCurrency(v.currencyCode) ||
    v.order.lines.some(l=>l.currencyCode !== v.currencyCode || l.conversionNumerator !== '1' || l.conversionDenominator !== '1') ||
    !isInventoryPositiveInt64(v.expectedTotalMinor) || !(v.receivedMinor === '0' || isInventoryPositiveInt64(v.receivedMinor)) || v.confirmed !== true || typeof v.allowSetup !== 'boolean') return false
  const total=BigInt(v.expectedTotalMinor), received=BigInt(v.receivedMinor)
  return v.mode==='CREDIT'? received===0n : v.mode==='FULL'?received===total : v.mode==='PARTIAL'&&received>0n&&received<total
}
export function isMatchingDirectSaleResult(v:unknown,q:DirectSaleRequest):v is DirectSaleResult {
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,['legalEntityId','branchId','orderId','orderCode','deliveryId','deliveryCode','invoiceId','invoiceCode','journalCode','receiptCode','receiptJournalCode','currencyCode','totalMinor','receivedMinor','outstandingMinor','idempotencyKey']) ||
    v.legalEntityId!==q.order.legalEntityId || v.branchId!==q.order.branchId || v.idempotencyKey!==q.order.idempotencyKey ||
    !isInventoryUuid(v.orderId)||!isInventoryUuid(v.deliveryId)||!isInventoryUuid(v.invoiceId)||v.currencyCode!==q.currencyCode||v.totalMinor!==q.expectedTotalMinor||v.receivedMinor!==q.receivedMinor||
    v.outstandingMinor!==(BigInt(q.expectedTotalMinor)-BigInt(q.receivedMinor)).toString()) return false
  const code=(x:unknown,p:string)=>typeof x==='string'&&new RegExp('^'+p+'-\\d{6,12}$').test(x)
  return code(v.orderCode,'SO')&&code(v.deliveryCode,'DN')&&code(v.invoiceCode,'SI')&&code(v.journalCode,'SIJ')&&
    (q.mode==='CREDIT'?v.receiptCode===null&&v.receiptJournalCode===null:code(v.receiptCode,'SR')&&code(v.receiptJournalCode,'SRJ'))
}
