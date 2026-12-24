import { isPartyOpeningId,type PartyOpeningScope,type PartyFinancialAccountSummary } from './party-opening'
import { isPaymentMovementKind,type PaymentMovementKind } from './payments/payment-display'
import { isCurrencyCode } from './money'
export const PARTY_FINANCIAL_METHODS={STATEMENT:'parties.financial.statement',DIRECTORY:'parties.financial.directory'} as const
export interface PartyStatementRequest extends PartyOpeningScope {partyId:string; accountId:string; page:number;pageSize:number}
export interface PartyDirectoryRequest extends PartyOpeningScope {partyIds:readonly string[]}
export interface PartyStatementEntry {
  id:string;journalId:string;sourceType:string;sourceId:string|null;documentNumber:string|null;accountingDate:string;
  movementKind?:PaymentMovementKind;invoiceCode?:string|null;receiptNumber?:string|null;
  debitMinor:string;creditMinor:string;balanceAfterMinor:string;status:'POSTED'|'REVERSED'
}
export interface PartyStatementResult {account:PartyFinancialAccountSummary;items:readonly PartyStatementEntry[];total:number;page:number;pageSize:number}
export interface PartyDirectoryEntry {partyId:string;accounts:readonly PartyFinancialAccountSummary[]}
export interface PartyDirectoryResult {items:readonly PartyDirectoryEntry[]}
const obj=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x)
const exact=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const pos=(x:unknown,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=1&&x<=max
const count=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0
const scope=(x:Record<string,unknown>)=>isPartyOpeningId(x.legalEntityId)&&isPartyOpeningId(x.branchId)
const signed=(x:unknown)=>typeof x==='string'&&/^-?(0|[1-9][0-9]{0,19})$/.test(x)
const uint=(x:unknown)=>typeof x==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(x)&&BigInt(x)<=9223372036854775807n
const optionalText=(x:unknown)=>x===null||typeof x==='string'
export function isPartyStatementRequest(x:unknown):x is PartyStatementRequest{
 return obj(x)&&exact(x,['legalEntityId','branchId','partyId','accountId','page','pageSize'])&&scope(x)&&isPartyOpeningId(x.partyId)&&isPartyOpeningId(x.accountId)&&pos(x.page,100000)&&pos(x.pageSize,100)
}
export function isPartyDirectoryRequest(x:unknown):x is PartyDirectoryRequest{
 return obj(x)&&exact(x,['legalEntityId','branchId','partyIds'])&&scope(x)&&Array.isArray(x.partyIds)&&x.partyIds.length>=1&&x.partyIds.length<=100&&x.partyIds.every(isPartyOpeningId)&&new Set(x.partyIds).size===x.partyIds.length
}
export function isPartyFinancialSummary(x:unknown):x is PartyFinancialAccountSummary{
 return obj(x)&&isPartyOpeningId(x.id)&&typeof x.accountCode==='string'&&(x.accountType==='RECEIVABLE'||x.accountType==='PAYABLE')&&isCurrencyCode(x.currencyCode)&&typeof x.currencyMinorUnits==='number'&&Number.isInteger(x.currencyMinorUnits)&&x.currencyMinorUnits>=0&&x.currencyMinorUnits<=9&&signed(x.balanceMinor)&&signed(x.openingMinor)
}
export function isPartyDirectoryResult(x:unknown,q:PartyDirectoryRequest):x is PartyDirectoryResult{
 return obj(x)&&Array.isArray(x.items)&&x.items.length===q.partyIds.length&&new Set(x.items.map(i=>obj(i)?i.partyId:null)).size===q.partyIds.length&&x.items.every(i=>obj(i)&&typeof i.partyId==='string'&&q.partyIds.includes(i.partyId)&&Array.isArray(i.accounts)&&i.accounts.every(isPartyFinancialSummary))
}
export function isPartyStatementResult(x:unknown,q:PartyStatementRequest):x is PartyStatementResult{
 return obj(x)&&isPartyFinancialSummary(x.account)&&x.account.id===q.accountId&&x.page===q.page&&x.pageSize===q.pageSize&&count(x.total)&&Array.isArray(x.items)&&x.items.length<=q.pageSize&&x.items.every(i=>obj(i)&&isPartyOpeningId(i.id)&&isPartyOpeningId(i.journalId)&&typeof i.sourceType==='string'&&optionalText(i.sourceId)&&optionalText(i.documentNumber)&&typeof i.accountingDate==='string'&&Number.isFinite(Date.parse(i.accountingDate))&&(i.movementKind===undefined||isPaymentMovementKind(i.movementKind))&&(i.invoiceCode===undefined||optionalText(i.invoiceCode))&&(i.receiptNumber===undefined||optionalText(i.receiptNumber))&&uint(i.debitMinor)&&uint(i.creditMinor)&&signed(i.balanceAfterMinor)&&(i.status==='POSTED'||i.status==='REVERSED'))
}
