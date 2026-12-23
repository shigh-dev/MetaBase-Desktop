import {isPaymentObject,isPaymentScope,isPaymentPage,paymentKeys,isPaymentText,type PaymentPageRequest} from './payments/payment-common'
export const TRADE_RETURN_METHODS={PREVIEW:'trade-returns.paper.preview',POST:'trade-returns.paper.post',CORRECT:'trade-returns.paper.correct',HISTORY:'trade-returns.paper.history',SOURCES:'trade-returns.paper.sources'} as const
export interface PaperReturnQuery extends PaymentPageRequest {direction:'SALES'|'PURCHASE'}
export function isPaperReturnQuery(v:unknown):v is PaperReturnQuery{return isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','direction'])&&isPaymentScope(v)&&isPaymentPage(v)&&(v.direction==='SALES'||v.direction==='PURCHASE')}
export interface PaperSourceDirectory {openings:{id:string;code:string;partyName:string;currencyCode:string;minorUnits:number;outstandingMinor:string}[];products:{id:string;variantId:string;unitId:string;label:string;scale:number}[];warehouses:{id:string;label:string}[];truncated:boolean;openingMore:boolean;productMore:boolean;warehouseMore:boolean}

export interface PaperSourceQuery extends PaperReturnQuery {productSearch?:string;warehouseSearch?:string;openingSearch?:string;productPage?:number;warehousePage?:number}
export function isPaperSourceQuery(v:unknown):v is PaperSourceQuery{
 return isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','direction'],['productSearch','warehouseSearch','openingSearch','productPage','warehousePage'])&&isPaymentScope(v)&&isPaymentPage(v)&&(v.direction==='SALES'||v.direction==='PURCHASE')&&[v.productSearch,v.warehouseSearch,v.openingSearch].every(s=>s===undefined||isPaymentText(s,0,120)&&s===s.trim())&&[v.productPage,v.warehousePage].every(n=>n===undefined||typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&n<=100000)
}
