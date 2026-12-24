import { isPaymentObject as obj, paymentKeys, isPaymentScope, isPaymentPage, isPaymentId, isPaymentMinor, isPaymentKey, isPaymentText, isPaymentCurrency, isPaymentSignedMinor, type PaymentBranchScope, type PaymentPageRequest, type PaymentDirection, type PaymentPageResult } from './payment-common'
import type { PartyAccountType } from '../party-accounts'
export const PARTY_SETTLEMENT_METHODS={
  ACCOUNTS:'payments.party-settlements.accounts',
  TARGETS:'payments.party-settlements.targets',
  HISTORY:'payments.party-settlements.history',
  OPTIONS:'payments.party-settlements.options',
  POST:'payments.party-settlements.post',
  REVERSE:'payments.party-settlements.reverse'
} as const
export const PARTY_SETTLEMENT_SOURCE='PARTY_SETTLEMENT_V1' as const
export const PARTY_SETTLEMENT_OPERATIONS=['SETTLE','LOAN','ADVANCE','REFUND'] as const
export type PartySettlementOperation=typeof PARTY_SETTLEMENT_OPERATIONS[number]
export type PartySettlementTargetKind='OPENING'|'CREDIT'|'INVOICE'|'RETURN'
export type PartySettlementRole='ALL'|'CUSTOMER'|'SUPPLIER'
export const PARTY_SETTLEMENT_BALANCE_FILTERS=['OUTSTANDING','CREDIT','HISTORY','ALL'] as const
export type PartySettlementBalanceFilter=typeof PARTY_SETTLEMENT_BALANCE_FILTERS[number]
export interface PartySettlementAccountQuery extends PaymentPageRequest {accountId?:string;partyId?:string;invoiceId?:string;search:string;role:PartySettlementRole;accountType:PartyAccountType|'ALL';balanceFilter?:PartySettlementBalanceFilter}
export function matchesSettlementBalance(filter:PartySettlementBalanceFilter,balanceMinor:string,hasHistory:boolean):boolean{
 const amount=BigInt(balanceMinor)
 return filter==='ALL'||(filter==='OUTSTANDING'?amount>0n:filter==='CREDIT'?amount<0n:amount===0n&&hasHistory)
}
export interface PartySettlementAccount {
 id:string;partyId:string;partyName:string;partyCode:string;accountCode:string;accountType:PartyAccountType;currencyCode:string;minorUnits:number;balanceMinor:string;openingMinor:string;status:string
}
export interface PartySettlementTargetQuery extends PaymentPageRequest {accountId:string;kind:PartySettlementTargetKind;invoiceId?:string}
export interface PartySettlementTarget {id:string;kind:PartySettlementTargetKind;code:string;date:string;description:string|null;amountMinor:string;outstandingMinor:string;verified:boolean}
export interface PartySettlementHistoryQuery extends PaymentPageRequest {accountId:string}
export interface PartySettlementReceipt {
 id:string;code:string;date:string;partyId:string;partyAccountId:string;name:string;partyCode:string;accountType:PartyAccountType;currencyCode:string;minorUnits:number;direction:PaymentDirection;purpose:PartySettlementOperation|'REVERSAL'|'LEGACY';amountMinor:string;description:string|null;reference:string|null;targetKind:PartySettlementTargetKind|null;targetId:string|null;targetCode:string|null;beforeMinor:string|null;afterMinor:string|null;journalId:string|null;reversesPaymentId:string|null;reversed:boolean;canReverse:boolean;storeName:string|null;operator:string|null;status:'POSTED';version:number
}
export interface PartySettlementOptionsRequest extends PaymentBranchScope {accountId:string;operation:PartySettlementOperation;targetKind:PartySettlementTargetKind|null;targetId:string|null}
export interface PartySettlementOptions {account:PartySettlementAccount;target:PartySettlementTarget|null;direction:PaymentDirection;cashMinor:string;currencyRate:string|null;rateId:string|null;methodName:string|null;blocker:string|null;fingerprint:string}
/** Every new movement has explicit intent and a document/reference. The server computes direction, never trusts it from the client. */
export interface PartySettlementPost extends PartySettlementOptionsRequest {amountMinor:string;expectedBalanceMinor:string;expectedOutstandingMinor:string|null;fingerprint:string;description:string;reference?:string;idempotencyKey:string;confirmed:true}
export interface PartySettlementReverse extends PaymentBranchScope {paymentId:string;expectedBalanceMinor:string;reason:string;idempotencyKey:string;confirmed:true}
export type PartySettlementAccounts=PaymentPageResult<PartySettlementAccount>
export type PartySettlementTargets=PaymentPageResult<PartySettlementTarget>
export type PartySettlementHistory=PaymentPageResult<PartySettlementReceipt>
const type=(v:unknown):v is PartyAccountType=>v==='RECEIVABLE'||v==='PAYABLE'
const target=(v:unknown):v is PartySettlementTargetKind=>v==='OPENING'||v==='CREDIT'||v==='INVOICE'||v==='RETURN'
const op=(v:unknown):v is PartySettlementOperation=>PARTY_SETTLEMENT_OPERATIONS.some(x=>x===v)
const strictText=(v:unknown,min:number,max:number)=>isPaymentText(v,min,max)&&typeof v==='string'&&v===v.trim()
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const opts=(v:Record<string,unknown>)=>isPaymentScope(v)&&isPaymentId(v.accountId)&&op(v.operation)&&
 (v.operation==='SETTLE'?target(v.targetKind)&&v.targetKind!=='RETURN'&&isPaymentId(v.targetId):v.operation==='REFUND'?v.targetKind==='RETURN'&&isPaymentId(v.targetId):v.targetKind===null&&v.targetId===null)
export function isPartySettlementAccountQuery(v:unknown):v is PartySettlementAccountQuery{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','search','role','accountType'],['accountId','partyId','invoiceId','balanceFilter'])&&(v.balanceFilter===undefined||PARTY_SETTLEMENT_BALANCE_FILTERS.some(f=>f===v.balanceFilter))&&isPaymentPage(v)&&strictText(v.search,0,120)&&['ALL','CUSTOMER','SUPPLIER'].some(r=>v.role===r)&&(type(v.accountType)||v.accountType==='ALL')&&(v.accountId===undefined||isPaymentId(v.accountId))&&(v.partyId===undefined||isPaymentId(v.partyId))&&(v.invoiceId===undefined||isPaymentId(v.invoiceId)&&type(v.accountType))
}
export function isPartySettlementTargetQuery(v:unknown):v is PartySettlementTargetQuery{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','accountId','kind'],['invoiceId'])&&isPaymentPage(v)&&isPaymentId(v.accountId)&&target(v.kind)&&(v.invoiceId===undefined||(v.kind==='INVOICE'||v.kind==='RETURN')&&isPaymentId(v.invoiceId))
}
export function isPartySettlementHistoryQuery(v:unknown):v is PartySettlementHistoryQuery{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','page','pageSize','accountId'])&&isPaymentPage(v)&&isPaymentId(v.accountId)
}
export function isPartySettlementOptionsRequest(v:unknown):v is PartySettlementOptionsRequest{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','accountId','operation','targetKind','targetId'])&&opts(v)
}
export function isPartySettlementPost(v:unknown):v is PartySettlementPost{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','accountId','operation','targetKind','targetId','amountMinor','expectedBalanceMinor','expectedOutstandingMinor','fingerprint','description','idempotencyKey','confirmed'],['reference'])&&opts(v)&&isPaymentMinor(v.amountMinor)&&isPaymentSignedMinor(v.expectedBalanceMinor)&&((v.operation==='SETTLE'||v.operation==='REFUND')?isPaymentMinor(v.expectedOutstandingMinor):v.expectedOutstandingMinor===null)&&hash(v.fingerprint)&&strictText(v.description,v.operation==='SETTLE'?0:1,500)&&(v.reference===undefined||strictText(v.reference,1,120))&&isPaymentKey(v.idempotencyKey)&&v.confirmed===true
}
export function isPartySettlementReverse(v:unknown):v is PartySettlementReverse{
 return obj(v)&&paymentKeys(v,['legalEntityId','branchId','paymentId','expectedBalanceMinor','reason','idempotencyKey','confirmed'])&&isPaymentScope(v)&&isPaymentId(v.paymentId)&&isPaymentSignedMinor(v.expectedBalanceMinor)&&strictText(v.reason,1,500)&&isPaymentKey(v.idempotencyKey)&&v.confirmed===true
}
export function settlementDirection(accountType:PartyAccountType,operation:PartySettlementOperation):PaymentDirection{
 return (accountType==='RECEIVABLE')===(operation==='SETTLE')?'RECEIPT':'DISBURSEMENT'
}
export function settlementNormalDelta(operation:PartySettlementOperation,amount:bigint):bigint{return operation==='SETTLE'?-amount:amount}
export function proportionalBase(totalMinor:bigint,totalBase:bigint,remainingBefore:bigint,remainingAfter:bigint):bigint{
 if(totalMinor<=0n||totalBase<=0n||remainingAfter<0n||remainingBefore<remainingAfter||remainingBefore>totalMinor)throw new Error('INVALID_SETTLEMENT_CARRY')
 const rounded=(remaining:bigint)=>(totalBase*remaining+totalMinor/2n)/totalMinor
 return rounded(remainingBefore)-rounded(remainingAfter)
}
export function settlementCashBase(amount:bigint,nativeBalance:bigint,baseBalance:bigint):bigint{
 if(amount<=0n||nativeBalance<amount||baseBalance<=0n)throw new Error('INSUFFICIENT_CASH')
 return (amount*baseBalance+nativeBalance/2n)/nativeBalance
}
const nullable=(v:unknown)=>v===null||typeof v==='string'
const scale=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=6
export const isPartySettlementAccount=(v:unknown):v is PartySettlementAccount=>obj(v)&&isPaymentId(v.id)&&isPaymentId(v.partyId)&&typeof v.partyName==='string'&&typeof v.partyCode==='string'&&typeof v.accountCode==='string'&&type(v.accountType)&&isPaymentCurrency(v.currencyCode)&&scale(v.minorUnits)&&isPaymentSignedMinor(v.balanceMinor)&&isPaymentSignedMinor(v.openingMinor)&&typeof v.status==='string'
export const isPartySettlementTarget=(v:unknown):v is PartySettlementTarget=>obj(v)&&isPaymentId(v.id)&&target(v.kind)&&typeof v.code==='string'&&typeof v.date==='string'&&nullable(v.description)&&isPaymentMinor(v.amountMinor)&&isPaymentSignedMinor(v.outstandingMinor)&&typeof v.verified==='boolean'
export const isPartySettlementReceipt=(v:unknown):v is PartySettlementReceipt=>obj(v)&&isPaymentId(v.id)&&isPaymentId(v.partyId)&&isPaymentId(v.partyAccountId)&&typeof v.code==='string'&&typeof v.date==='string'&&typeof v.name==='string'&&typeof v.partyCode==='string'&&type(v.accountType)&&isPaymentCurrency(v.currencyCode)&&scale(v.minorUnits)&&(v.direction==='RECEIPT'||v.direction==='DISBURSEMENT')&&(op(v.purpose)||v.purpose==='REVERSAL'||v.purpose==='LEGACY')&&isPaymentMinor(v.amountMinor)&&nullable(v.description)&&nullable(v.reference)&&(v.targetKind===null||target(v.targetKind))&&(v.targetId===null||isPaymentId(v.targetId))&&nullable(v.targetCode)&&(v.beforeMinor===null||isPaymentSignedMinor(v.beforeMinor))&&(v.afterMinor===null||isPaymentSignedMinor(v.afterMinor))&&(v.journalId===null||isPaymentId(v.journalId))&&(v.reversesPaymentId===null||isPaymentId(v.reversesPaymentId))&&typeof v.reversed==='boolean'&&typeof v.canReverse==='boolean'&&nullable(v.storeName)&&nullable(v.operator)&&v.status==='POSTED'&&typeof v.version==='number'&&Number.isSafeInteger(v.version)&&v.version>0
export function isPartySettlementPage<T>(v:unknown,q:{page:number;pageSize:number},check:(v:unknown)=>v is T):v is PaymentPageResult<T>{
 return obj(v)&&v.page===q.page&&v.pageSize===q.pageSize&&typeof v.total==='number'&&Number.isSafeInteger(v.total)&&v.total>=0&&Array.isArray(v.items)&&v.items.length<=q.pageSize&&v.items.every(check)
}
export function isPartySettlementOptions(v:unknown):v is PartySettlementOptions{
 return obj(v)&&isPartySettlementAccount(v.account)&&(v.target===null||isPartySettlementTarget(v.target))&&(v.direction==='RECEIPT'||v.direction==='DISBURSEMENT')&&isPaymentSignedMinor(v.cashMinor)&&nullable(v.currencyRate)&&nullable(v.rateId)&&nullable(v.methodName)&&nullable(v.blocker)&&hash(v.fingerprint)
}
/** A return-credit refund can never exceed actual verified receipts less the net invoice value. */
export function returnRefundRemaining(total:bigint,paid:bigint,credited:bigint,refunded:bigint):bigint{
 const max=9223372036854775807n
 if(total<=0n||total>max||paid<0n||paid>total||credited<0n||credited>total||refunded<0n)throw new RangeError('INVALID_RETURN_REFUND')
 const raw=paid+credited-total,limit=raw>0n?raw:0n
 if(refunded>limit)throw new RangeError('RETURN_REFUND_EXCEEDS_CREDIT')
 return limit-refunded
}
