// src/shared/contracts/sales/sales-direct.ts
import { hasExactInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryPositiveInt64, isInventoryUnsignedInt64, isInventoryScale, isInventoryEventKey } from '../inventory-validation'
import { isCreateSalesOrderRequest } from './sales-orders'
import type { CreateSalesOrderRequest } from './sales-orders'
import { isSalesCurrency } from './sales-validation'
import type { SalesCurrency } from './sales-validation'
import { isInvoiceLabor, laborAmount } from '../invoice-labor'
import type { InvoiceLabor } from '../invoice-labor'
export const SALES_DIRECT_METHODS = { EXECUTE: 'sales.direct.execute' } as const
export type DirectSaleMode = 'CREDIT' | 'PARTIAL' | 'FULL'
export interface DirectSaleExpectedLine {
  readonly lineKey: string
  readonly priceListId: string | null
  readonly priceListItemId: string | null
  readonly fxRateReference?: string | null
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
}
export interface DirectSaleRequest {
  readonly order: CreateSalesOrderRequest
  readonly currencyCode: SalesCurrency
  readonly expectedTotalMinor: string
  readonly labor?: InvoiceLabor
  readonly expectedLines?: readonly DirectSaleExpectedLine[]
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
  readonly deliveries?: readonly {id:string;code:string;warehouseId:string}[]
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
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,['order','currencyCode','expectedTotalMinor','receivedMinor','mode','confirmed','allowSetup', ...(Object.hasOwn(v, 'expectedLines') ? ['expectedLines'] : []), ...(Object.hasOwn(v, 'labor') ? ['labor'] : [])]) ||
    !isCreateSalesOrderRequest(v.order) || v.order.orderCode !== undefined || v.order.orderDate !== undefined || v.order.requestedDeliveryAt !== undefined || v.order.allowPartialDelivery !== false ||
    !isInventoryUuid(v.order.idempotencyKey) || v.order.lines.length > 50 || !isSalesCurrency(v.currencyCode) ||
    v.order.lines.some(l=>l.currencyCode !== v.currencyCode || l.conversionNumerator !== '1' || l.conversionDenominator !== '1') ||
    !isInventoryPositiveInt64(v.expectedTotalMinor) || !(v.receivedMinor === '0' || isInventoryPositiveInt64(v.receivedMinor)) || v.confirmed !== true || typeof v.allowSetup !== 'boolean') return false
  if (v.labor !== undefined && (!isInvoiceLabor(v.labor) || v.labor.currencyCode !== v.currencyCode)) return false
  if (Object.hasOwn(v, 'expectedLines')) {
    if (!Array.isArray(v.expectedLines) || v.expectedLines.length !== v.order.lines.length ||
      !v.expectedLines.every(isDirectSaleExpectedLine)) return false
    const quotes = new Map(v.expectedLines.map(line => [line.lineKey, line]))
    if (quotes.size !== v.order.lines.length ||
      !v.order.lines.every(line => {const quote=quotes.get(line.lineKey);return !!quote&&(line.manualPrice ? quote.priceListId===null&&quote.priceListItemId===null&&quote.unitPriceScaled===line.manualPrice.unitPriceScaled&&quote.unitPriceScale===line.manualPrice.unitPriceScale : !!line.priceListId&&quote.priceListId===line.priceListId&&quote.priceListItemId!==null)}) ||
      (v.expectedLines.reduce((sum, line) => sum + BigInt(line.grossAmountMinor), 0n) + laborAmount(v.labor, v.currencyCode)).toString() !== v.expectedTotalMinor) return false
  }
  const total=BigInt(v.expectedTotalMinor), received=BigInt(v.receivedMinor)
  return v.mode==='CREDIT'? received===0n : v.mode==='FULL'?received===total : v.mode==='PARTIAL'&&received>0n&&received<total
}
function isDirectSaleExpectedLine(value: unknown): value is DirectSaleExpectedLine {
  return isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['lineKey','priceListId','priceListItemId','unitPriceScaled','unitPriceScale','grossAmountMinor',...(Object.hasOwn(value,'fxRateReference')?['fxRateReference']:[])]) &&
    isInventoryEventKey(value.lineKey) && ((value.priceListId===null&&value.priceListItemId===null)||(isInventoryUuid(value.priceListId)&&isInventoryUuid(value.priceListItemId))) && (!Object.hasOwn(value,'fxRateReference')||value.fxRateReference===null||isInventoryUuid(value.fxRateReference)) &&
    isInventoryPositiveInt64(value.unitPriceScaled) && isInventoryScale(value.unitPriceScale) &&
    isInventoryUnsignedInt64(value.grossAmountMinor)
}
export function isMatchingDirectSaleResult(v:unknown,q:DirectSaleRequest):v is DirectSaleResult {
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,['legalEntityId','branchId','orderId','orderCode','deliveryId','deliveryCode','invoiceId','invoiceCode','journalCode','receiptCode','receiptJournalCode','currencyCode','totalMinor','receivedMinor','outstandingMinor','idempotencyKey',...(Object.hasOwn(v,'deliveries')?['deliveries']:[])]) ||
    v.legalEntityId!==q.order.legalEntityId || v.branchId!==q.order.branchId || v.idempotencyKey!==q.order.idempotencyKey ||
    !isInventoryUuid(v.orderId)||!isInventoryUuid(v.deliveryId)||!isInventoryUuid(v.invoiceId)||v.currencyCode!==q.currencyCode||v.totalMinor!==q.expectedTotalMinor||v.receivedMinor!==q.receivedMinor||
    v.outstandingMinor!==(BigInt(q.expectedTotalMinor)-BigInt(q.receivedMinor)).toString()) return false
  if(v.deliveries!==undefined&&(!Array.isArray(v.deliveries)||!v.deliveries.length||!v.deliveries.every(d=>isInventoryRecord(d)&&isInventoryUuid(d.id)&&isInventoryUuid(d.warehouseId)&&typeof d.code==='string'&&/^DN-\d{6,12}$/.test(d.code))||!v.deliveries.some(d=>d.id===v.deliveryId&&d.code===v.deliveryCode)))return false
  const code=(x:unknown,p:string)=>typeof x==='string'&&new RegExp('^'+p+'-\\d{6,12}$').test(x)
  return code(v.orderCode,'SO')&&code(v.deliveryCode,'DN')&&code(v.invoiceCode,'SI')&&code(v.journalCode,'SIJ')&&
    (q.mode==='CREDIT'?v.receiptCode===null&&v.receiptJournalCode===null:code(v.receiptCode,'SR')&&code(v.receiptJournalCode,'SRJ'))
}
