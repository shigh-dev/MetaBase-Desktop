import {isPaymentId,isPaymentMinor,isPaymentText,isPaymentScope,paymentKeys,isPaymentObject,isPaymentKey,type PaymentBranchScope} from './payments/payment-common'
import {allocateReturnCost} from './sales/sales-returns/sales-return-credit'
export interface PaperTradeSource {
 openingId:string;reference:string;lineNumber:number;paperDate:string;productId:string;productVariantId:string;warehouseId:string;unitId:string;quantityScale:number;quantityScaled:string;amountMinor:string;costMinor:string;description:string
}
export interface PaperReturnPreviewRequest extends PaymentBranchScope {source:PaperTradeSource;quantityScaled:string;reference:string;description:string}
export interface PaperReturnPost extends PaperReturnPreviewRequest {operationId:string;fingerprint:string;confirmed:true}
export interface PaperReturnResult {id:string;code:string;direction:'SALES'|'PURCHASE';currencyCode:string;minorUnits:number;amountMinor:string;costMinor:string;quantityScaled:string;openingAfterMinor:string;postedAt:string;journalId:string}
export interface PaperReturnPreview {direction:'SALES'|'PURCHASE';partyName:string;productName:string;currencyCode:string;minorUnits:number;amountMinor:string;costMinor:string;quantityRemaining:string;openingBeforeMinor:string;openingAfterMinor:string;fingerprint:string}
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
const txt=(v:unknown,n:number)=>isPaymentText(v,1,n)&&typeof v==='string'&&v===v.trim()
export function isPaperTradeSource(v:unknown):v is PaperTradeSource{
 return isPaymentObject(v)&&paymentKeys(v,['openingId','reference','lineNumber','paperDate','productId','productVariantId','warehouseId','unitId','quantityScale','quantityScaled','amountMinor','costMinor','description'])&&[v.openingId,v.productId,v.productVariantId,v.warehouseId,v.unitId].every(isPaymentId)&&txt(v.reference,120)&&typeof v.lineNumber==='number'&&Number.isInteger(v.lineNumber)&&v.lineNumber>=1&&v.lineNumber<=10000&&date(v.paperDate)&&typeof v.quantityScale==='number'&&Number.isInteger(v.quantityScale)&&v.quantityScale>=0&&v.quantityScale<=6&&[v.quantityScaled,v.amountMinor,v.costMinor].every(isPaymentMinor)&&txt(v.description,500)
}
const fields=['legalEntityId','branchId','source','quantityScaled','reference','description']
function basis(v:Record<string,unknown>){return isPaymentScope(v)&&isPaperTradeSource(v.source)&&isPaymentMinor(v.quantityScaled)&&BigInt(v.quantityScaled)<=BigInt(v.source.quantityScaled)&&txt(v.reference,120)&&txt(v.description,500)}
export function isPaperReturnPreview(v:unknown):v is PaperReturnPreviewRequest{return isPaymentObject(v)&&paymentKeys(v,fields)&&basis(v)}
export function isPaperReturnPost(v:unknown):v is PaperReturnPost{return isPaymentObject(v)&&paymentKeys(v,[...fields,'operationId','fingerprint','confirmed'])&&basis(v)&&isPaymentKey(v.operationId)&&typeof v.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(v.fingerprint)&&v.confirmed===true}
export function paperReturnAmounts(source:{quantityScaled:string;amountMinor:string;costMinor:string},previous:bigint,quantity:bigint){
 const total=BigInt(source.quantityScaled)
 return {amount:allocateReturnCost(BigInt(source.amountMinor),total,previous,quantity),cost:allocateReturnCost(BigInt(source.costMinor),total,previous,quantity)}
}
export interface PaperReturnCorrectionRequest extends PaymentBranchScope {returnId:string;reference:string;description:string;operationId:string;confirmed:true}
export function isPaperReturnCorrection(v:unknown):v is PaperReturnCorrectionRequest{
 return isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','returnId','reference','description','operationId','confirmed'])&&isPaymentScope(v)&&isPaymentId(v.returnId)&&txt(v.reference,120)&&txt(v.description,500)&&isPaymentKey(v.operationId)&&v.confirmed===true
}
