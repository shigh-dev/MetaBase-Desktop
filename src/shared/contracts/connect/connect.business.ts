// src/shared/contracts/connect/connect.business.ts
import { connectRecord, exactKeys } from './connect.protocol'
import { isSnapshot } from './connect.read'
import { PARTY_ROLE_TYPES, type PartyRoleType } from '../party-roles'
import type { ConnectDataset } from './connect.datasets'

interface BusinessSpec { readonly dataset: ConnectDataset; readonly fields: readonly string[] }
// Explicit read-only view registry. No SQL, arbitrary table or field names accepted from Renderer.
export const BRANCH_BUSINESS_VIEWS = {
 '/products': {dataset:'Product',fields:['code','name','kind','status','trackInventory','categoryId','baseUnitId','shortName','isSellable','isPurchasable','hasVariants']},
 '/catalog/categories': {dataset:'Category',fields:['code','name','status','parentCategoryId']},
 '/catalog/units': {dataset:'Unit',fields:['code','name','symbol','status']},
 '/parties': {dataset:'Party',fields:['code','displayName','legalName','status','preferredCurrencyCode']},
 '/inventory': {dataset:'StockBalance',fields:['productId','warehouseId','status','quantityScale','onHandQuantityScaled','reservedQuantityScaled','availableQuantityScaled','unitId','productVariantId','lotId']},
 '/warehouses': {dataset:'Warehouse',fields:['code','name','status']},
 '/sales/orders': {dataset:'SalesOrder',fields:['documentNumber','status','orderDate','customerPartyId']},
 '/sales/deliveries': {dataset:'DeliveryNote',fields:['documentNumber','status']},
 '/sales/invoices': {dataset:'SalesInvoice',fields:['documentNumber','customerNameSnapshot','status','invoiceDate']},
 '/sales-returns': {dataset:'SalesReturn',fields:['documentNumber','customerNameSnapshot','status','returnDate']},
 '/purchasing/orders': {dataset:'PurchaseOrder',fields:['documentNumber','status','orderDate','supplierPartyId']},
 '/purchasing/receipts': {dataset:'GoodsReceipt',fields:['documentNumber','status','physicallyReceivedAt','supplierPartyId']},
 '/purchasing/invoices': {dataset:'PurchaseInvoice',fields:['documentNumber','supplierNameSnapshot','status','invoiceDate']},
 '/purchase-returns': {dataset:'PurchaseReturn',fields:['documentNumber','supplierNameSnapshot','status','returnDate']},
 '/accounting': {dataset:'LedgerAccount',fields:['code','name','status','currencyCode']},
 '/accounting/periods': {dataset:'AccountingPeriod',fields:['periodCode','name','status','baseCurrencyCode','startsAt','endsAt']},
 '/accounting/journals': {dataset:'JournalEntry',fields:['documentNumber','status','accountingDate','baseCurrencyCode','baseDebitMinor','baseCreditMinor','lineCount']},
 '/accounting/journal-lines': {dataset:'JournalLine',fields:['journalEntryId','lineNumber','accountCodeSnapshot','accountNameSnapshot','currencyCode','debitMinor','creditMinor']},
 '/payments': {dataset:'Payment',fields:['documentNumber','partyNameSnapshot','status','settlementStatus','currencyCode','amountMinor','allocatedAmountMinor','unallocatedAmountMinor','paymentDate']},
 '/payments/refunds': {dataset:'Refund',fields:['documentNumber','status','currencyCode','amountMinor','refundDate']},
 '/payments/allocations': {dataset:'PaymentAllocation',fields:['targetDocumentNumberSnapshot','status','currencyCode','amountMinor','effectiveAt']},
 '/payments/expenses': {dataset:'Expense',fields:['documentNumber','status','expenseDate']},
 '/pricing/currencies': {dataset:'Currency',fields:['code','name','symbol','status']},
 '/pricing/price-lists': {dataset:'PriceList',fields:['code','name','currencyCode','status']}
} as const satisfies Readonly<Record<string,BusinessSpec>>
// Related datasets must already be present in the approved projection.
export const BRANCH_DOCUMENT_LINES = {
 '/sales/orders':['SalesOrderLine','salesOrderId'], '/sales/deliveries':['DeliveryNoteLine','deliveryNoteId'],
 '/sales/invoices':['SalesInvoiceLine','salesInvoiceId'], '/sales-returns':['SalesReturnLine','salesReturnId'],
 '/purchasing/orders':['PurchaseOrderLine','purchaseOrderId'], '/purchasing/receipts':['GoodsReceiptLine','goodsReceiptId'],
 '/purchasing/invoices':['PurchaseInvoiceLine','purchaseInvoiceId'], '/purchase-returns':['PurchaseReturnLine','purchaseReturnId']
} as const satisfies Readonly<Record<string,readonly [ConnectDataset,string]>>
export type BranchDocumentView=keyof typeof BRANCH_DOCUMENT_LINES
export const isBranchDocumentView=(v:unknown):v is BranchDocumentView=>typeof v==='string'&&Object.hasOwn(BRANCH_DOCUMENT_LINES,v)
export const hasBranchPartyName=(v:BranchBusinessView)=>v==='/sales/orders'||v==='/purchasing/orders'||v==='/purchasing/receipts'
export type BranchBusinessView = keyof typeof BRANCH_BUSINESS_VIEWS
export const isBranchBusinessView = (v:unknown):v is BranchBusinessView => typeof v==='string' && Object.hasOwn(BRANCH_BUSINESS_VIEWS,v)
export const BRANCH_SUMMARY_DATASETS=['Product','SalesInvoice','PurchaseInvoice','StockBalance','Payment','JournalEntry'] as const satisfies readonly ConnectDataset[]
export type BranchSummaryDataset=typeof BRANCH_SUMMARY_DATASETS[number]
export interface BranchSummary {revision:string;counts:Record<BranchSummaryDataset,number|null>}
export function isBranchSummary(v:unknown,revision:string):v is BranchSummary{
 return connectRecord(v)&&exactKeys(v,['revision','counts'])&&v.revision===revision&&connectRecord(v.counts)&&exactKeys(v.counts,[...BRANCH_SUMMARY_DATASETS])&&Object.values(v.counts).every(c=>c===null||typeof c==='number'&&Number.isSafeInteger(c)&&c>=0)
}
export interface BranchBusinessExportRequest {query:BranchBusinessQuery;format:'pdf'|'csv';locale:'en'|'fa'|'ps'}
export function isBranchBusinessExportRequest(v:unknown):v is BranchBusinessExportRequest{
 return connectRecord(v)&&exactKeys(v,['query','format','locale'])&&isBranchBusinessQuery(v.query)&&(v.format==='pdf'||v.format==='csv')&&(v.locale==='en'||v.locale==='fa'||v.locale==='ps')
}
export const BRANCH_BUSINESS_PAGE_SIZE=25
export interface BranchBusinessQuery {view:BranchBusinessView;revision:string;page:number;search:string}
export interface BranchBusinessRow {id:string;values:(string|null)[];categoryName:string|null;unitName:string|null;relatedCount:number|null;activeRoles:PartyRoleType[]|null;partyName:string|null;productName:string|null;warehouseName:string|null}
export interface BranchBusinessResult {view:BranchBusinessView;revision:string;page:number;search:string;total:number;items:BranchBusinessRow[]}
export function isBranchBusinessQuery(v:unknown):v is BranchBusinessQuery {
 return connectRecord(v)&&exactKeys(v,['view','revision','page','search'])&&isBranchBusinessView(v.view)&&isSnapshot(v.revision)&&typeof v.page==='number'&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000&&typeof v.search==='string'&&v.search.length<=120&&!/[\x00-\x1f\x7f]/.test(v.search)
}
const cell=(v:unknown):v is string|null=>v===null||typeof v==='string'&&v.length<=49152
export function isBranchBusinessResult(v:unknown,q:BranchBusinessQuery):v is BranchBusinessResult {
 if(!connectRecord(v)||!exactKeys(v,['view','revision','page','search','total','items'])||v.view!==q.view||v.revision!==q.revision||v.page!==q.page||v.search!==q.search||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.items)||v.items.length!==Math.min(BRANCH_BUSINESS_PAGE_SIZE,Math.max(0,v.total-(q.page-1)*BRANCH_BUSINESS_PAGE_SIZE)))return false
 const width=BRANCH_BUSINESS_VIEWS[q.view].fields.length
 return v.items.every(r=>connectRecord(r)&&exactKeys(r,['id','values','categoryName','unitName','relatedCount','activeRoles','partyName','productName','warehouseName'])&&typeof r.id==='string'&&r.id.length>0&&r.id.length<=128&&Array.isArray(r.values)&&r.values.length===width&&r.values.every(cell)&&cell(r.partyName)&&cell(r.productName)&&cell(r.warehouseName)&&(hasBranchPartyName(q.view)||r.partyName===null)&&(q.view==='/inventory'||r.productName===null&&r.warehouseName===null)&&cell(r.categoryName)&&cell(r.unitName)&&(q.view==='/products'||r.categoryName===null&&r.unitName===null)&&(r.relatedCount===null||(q.view==='/products'||q.view==='/catalog/categories'||isBranchDocumentView(q.view))&&typeof r.relatedCount==='number'&&Number.isSafeInteger(r.relatedCount)&&r.relatedCount>=0)&&(r.activeRoles===null||q.view==='/parties'&&Array.isArray(r.activeRoles)&&r.activeRoles.length<=PARTY_ROLE_TYPES.length&&r.activeRoles.every(role=>PARTY_ROLE_TYPES.includes(role))&&new Set(r.activeRoles).size===r.activeRoles.length))&&new Set(v.items.map(r=>r.id)).size===v.items.length
}
