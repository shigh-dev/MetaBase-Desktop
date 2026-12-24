// Consolidated, read-only history. ISO UTC bounds: start inclusive, end exclusive.
import {isPaymentObject as obj,paymentKeys,isPaymentPage,isPaymentId,isPaymentText,isPaymentCurrency,isPaymentMinor,isPaymentSignedMinor,type PaymentPageRequest,type PaymentPageResult,type PaymentDirection} from './payment-common'

export const PAYMENT_HISTORY_METHODS={LIST:'payments.history.list',PARTIES:'payments.history.parties',REPORT:'payments.history.report'} as const
export const PAYMENT_HISTORY_KINDS=['INVOICE','OPENING','SETTLEMENT','LOAN','ADVANCE','REFUND','CORRECTION','LEGACY'] as const
export type PaymentHistoryKind=typeof PAYMENT_HISTORY_KINDS[number]
export const PAYMENT_HISTORY_SORTS=['DATE_DESC','DATE_ASC','AMOUNT_DESC','AMOUNT_ASC'] as const
export type PaymentHistorySort=typeof PAYMENT_HISTORY_SORTS[number]

export interface PaymentHistoryQuery extends PaymentPageRequest {
 fromUtc:string|null;toUtcExclusive:string|null;partyId:string|null;search:string;
 currencyCode:string|null;direction:PaymentDirection|'ALL';kind:PaymentHistoryKind|'ALL';sort:PaymentHistorySort;
}
export interface PaymentHistoryRow {
 id:string;partyId:string;partyName:string;accountType:'RECEIVABLE'|'PAYABLE';
 date:string;direction:PaymentDirection;kind:PaymentHistoryKind;currencyCode:string;minorUnits:number;amountMinor:string;
 invoiceCode:string|null;receiptNumber:string|null;description:string|null;operator:string|null;
 methodName:string|null;beforeMinor:string|null;afterMinor:string|null;reversed:boolean;
}
export interface PaymentHistoryTotal {
 currencyCode:string;minorUnits:number;receivedMinor:string;paidMinor:string;netMinor:string;count:number;
}
export interface PaymentHistoryResult extends PaymentPageResult<PaymentHistoryRow> {
 totals:readonly PaymentHistoryTotal[];
 /** Available currencies in this branch, independent of the selected filters. */
 currencyOptions:readonly string[];
 /** Scope-level count of unsupported or inconsistent posted records, independent of search/kind. */
 excludedCount:number;
}
export interface PaymentHistoryPartyQuery extends PaymentPageRequest {search:string}
export interface PaymentHistoryParty {id:string;name:string}
export type PaymentHistoryParties=PaymentPageResult<PaymentHistoryParty>

const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const scale=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=6
const kind=(v:unknown):v is PaymentHistoryKind=>PAYMENT_HISTORY_KINDS.some(k=>k===v)
const direction=(v:unknown):v is PaymentDirection=>v==='RECEIPT'||v==='DISBURSEMENT'
const textOrNull=(v:unknown):v is string|null=>v===null||typeof v==='string'
const normalizedSearch=(v:unknown):v is string=>isPaymentText(v,0,120)&&v===v.trim()
const nullableBalance=(v:unknown)=>v===null||isPaymentSignedMinor(v)
const totalMinor=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,39})$/.test(v)
const netMinor=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|-?[1-9][0-9]{0,39})$/.test(v)
export function isHistoryUtc(v:unknown):v is string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v))return false
 const date=new Date(v)
 return Number.isFinite(date.getTime())&&date.toISOString()===v
}
export function isPaymentHistoryQuery(v:unknown):v is PaymentHistoryQuery{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','fromUtc','toUtcExclusive','partyId','search','currencyCode','direction','kind','sort'])&&isPaymentPage(v)
 &&(v.fromUtc===null||isHistoryUtc(v.fromUtc))&&(v.toUtcExclusive===null||isHistoryUtc(v.toUtcExclusive))
 &&(v.fromUtc===null||v.toUtcExclusive===null||v.fromUtc<v.toUtcExclusive)
 &&(v.partyId===null||isPaymentId(v.partyId))&&normalizedSearch(v.search)&&(v.currencyCode===null||isPaymentCurrency(v.currencyCode))
 &&(v.direction==='ALL'||direction(v.direction))&&(v.kind==='ALL'||kind(v.kind))
 &&PAYMENT_HISTORY_SORTS.some(s=>s===v.sort)&&(!String(v.sort).startsWith('AMOUNT_')||v.currencyCode!==null)
}
export function isPaymentHistoryPartyQuery(v:unknown):v is PaymentHistoryPartyQuery{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','search'])&&isPaymentPage(v)&&normalizedSearch(v.search)
}
export function isPaymentHistoryRow(v:unknown):v is PaymentHistoryRow{
 return obj(v)&&isPaymentId(v.id)&&isPaymentId(v.partyId)&&typeof v.partyName==='string'
 &&(v.accountType==='RECEIVABLE'||v.accountType==='PAYABLE')&&isHistoryUtc(v.date)&&direction(v.direction)&&kind(v.kind)
 &&isPaymentCurrency(v.currencyCode)&&scale(v.minorUnits)&&isPaymentMinor(v.amountMinor)
 &&textOrNull(v.invoiceCode)&&(v.receiptNumber===null||typeof v.receiptNumber==='string'&&/^\d{1,12}$/.test(v.receiptNumber))
 &&textOrNull(v.description)&&textOrNull(v.operator)&&textOrNull(v.methodName)&&nullableBalance(v.beforeMinor)&&nullableBalance(v.afterMinor)&&typeof v.reversed==='boolean'
}
export function isPaymentHistoryTotal(v:unknown):v is PaymentHistoryTotal{
 return obj(v)&&isPaymentCurrency(v.currencyCode)&&scale(v.minorUnits)&&totalMinor(v.receivedMinor)&&totalMinor(v.paidMinor)&&netMinor(v.netMinor)&&count(v.count)&&v.count>0
 &&BigInt(v.receivedMinor)-BigInt(v.paidMinor)===BigInt(v.netMinor)
}
function validPage(v:Record<string,unknown>,q:PaymentPageRequest){
 return v.page===q.page&&v.pageSize===q.pageSize&&count(v.total)&&Array.isArray(v.items)&&v.items.length===Math.max(0,Math.min(q.pageSize,v.total-(q.page-1)*q.pageSize))
}
export function isPaymentHistoryResult(v:unknown,q:PaymentHistoryQuery):v is PaymentHistoryResult{
 if(!obj(v)||!validPage(v,q)||!count(v.excludedCount)||!Array.isArray(v.items)||!v.items.every(isPaymentHistoryRow)||!Array.isArray(v.totals)||!v.totals.every(isPaymentHistoryTotal)||!Array.isArray(v.currencyOptions)||!v.currencyOptions.every(isPaymentCurrency)||new Set(v.currencyOptions).size!==v.currencyOptions.length)return false
 const items=v.items,totals=v.totals
 if(new Set(items.map(r=>r.id)).size!==items.length||new Set(totals.map(t=>t.currencyCode)).size!==totals.length||totals.reduce((n,t)=>n+t.count,0)!==v.total)return false
 if(q.currencyCode!==null&&totals.some(t=>t.currencyCode!==q.currencyCode))return false
 return items.every(r=>(q.partyId===null||r.partyId===q.partyId)&&(q.currencyCode===null||r.currencyCode===q.currencyCode)&&(q.direction==='ALL'||r.direction===q.direction)&&(q.kind==='ALL'||r.kind===q.kind)&&(q.fromUtc===null||r.date>=q.fromUtc)&&(q.toUtcExclusive===null||r.date<q.toUtcExclusive)&&totals.some(t=>t.currencyCode===r.currencyCode&&t.minorUnits===r.minorUnits))
}
export function isPaymentHistoryParties(v:unknown,q:PaymentHistoryPartyQuery):v is PaymentHistoryParties{
 return obj(v)&&validPage(v,q)&&Array.isArray(v.items)&&v.items.every(r=>obj(r)&&isPaymentId(r.id)&&typeof r.name==='string')&&new Set(v.items.map(r=>r.id)).size===v.items.length
}


// Reports are one verified database snapshot, never a mix of independently read pages.
export const PAYMENT_HISTORY_REPORT_LIMIT=300
export type PaymentHistoryReportRow=Pick<PaymentHistoryRow,'partyName'|'accountType'|'date'|'direction'|'kind'|'currencyCode'|'minorUnits'|'amountMinor'|'invoiceCode'|'receiptNumber'|'reversed'>
export interface PaymentHistoryReport {items:readonly PaymentHistoryReportRow[];total:number;totals:readonly PaymentHistoryTotal[];excludedCount:number;partyName:string|null;entityName:string;branchName:string;generatedAt:string}
export function isPaymentHistoryReportQuery(v:unknown):v is PaymentHistoryQuery{
 return isPaymentHistoryQuery(v)&&v.page===1
}
export function isPaymentHistoryReport(v:unknown,q:PaymentHistoryQuery):v is PaymentHistoryReport{
 if(!obj(v)||!count(v.total)||v.total>PAYMENT_HISTORY_REPORT_LIMIT||!count(v.excludedCount)||!textOrNull(v.partyName)||typeof v.entityName!=='string'||typeof v.branchName!=='string'||!isHistoryUtc(v.generatedAt)||!Array.isArray(v.items)||v.items.length!==v.total||!Array.isArray(v.totals)||!v.totals.every(isPaymentHistoryTotal))return false
 const totals=v.totals
 if(new Set(totals.map(t=>t.currencyCode)).size!==totals.length)return false
 const sums=new Map<string,{received:bigint;paid:bigint;count:number;scale:number}>()
 for(const r of v.items){
  if(!obj(r)||typeof r.partyName!=='string'||(r.accountType!=='RECEIVABLE'&&r.accountType!=='PAYABLE')||!isHistoryUtc(r.date)||!direction(r.direction)||!kind(r.kind)||!isPaymentCurrency(r.currencyCode)||!scale(r.minorUnits)||!isPaymentMinor(r.amountMinor)||!textOrNull(r.invoiceCode)||!(r.receiptNumber===null||typeof r.receiptNumber==='string'&&/^\d{1,12}$/.test(r.receiptNumber))||typeof r.reversed!=='boolean')return false
  if((q.fromUtc!==null&&r.date<q.fromUtc)||(q.toUtcExclusive!==null&&r.date>=q.toUtcExclusive)||(q.currencyCode!==null&&r.currencyCode!==q.currencyCode)||(q.direction!=='ALL'&&r.direction!==q.direction)||(q.kind!=='ALL'&&r.kind!==q.kind))return false
  const n=sums.get(r.currencyCode)??{received:0n,paid:0n,count:0,scale:r.minorUnits}
  if(n.scale!==r.minorUnits)return false
  if(r.direction==='RECEIPT')n.received+=BigInt(r.amountMinor);else n.paid+=BigInt(r.amountMinor)
  n.count++;sums.set(r.currencyCode,n)
 }
 return sums.size===totals.length&&totals.every(t=>{const n=sums.get(t.currencyCode);return !!n&&n.count===t.count&&n.scale===t.minorUnits&&n.received.toString()===t.receivedMinor&&n.paid.toString()===t.paidMinor})
}
