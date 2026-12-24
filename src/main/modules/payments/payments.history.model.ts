import type { Prisma } from '../../../../generated/prisma/client'
import { numericReceiptNumber,visibleInvoiceNumber } from '../../../shared/contracts/payments/payment-display'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import type { PaymentHistoryKind,PaymentHistoryRow } from '../../../shared/contracts/payments/payment-history'
import type { PartySettlementReceipt } from '../../../shared/contracts/payments/party-settlements'
import type { Scope } from './payments.party-settlements.integrity'

export const HISTORY_SOURCES=[PARTY_SETTLEMENT_SOURCE,'SALES_INVOICE','PURCHASE_INVOICE','CUSTOMER_ACCOUNT'] as const
export const historySelect={
 id:true,tenantId:true,legalEntityId:true,branchId:true,partyId:true,partyAccountId:true,partyNameSnapshot:true,
 sourceDocumentType:true,sourceDocumentId:true,status:true,direction:true,amountMinor:true,currencyCode:true,
 paymentDate:true,postedAt:true,postedById:true,reversesPaymentId:true,internalNotes:true,paymentCode:true,
 party:{select:{id:true,displayName:true,normalizedName:true}},
 partyAccount:{select:{id:true,partyId:true,accountType:true,currencyCode:true}},
 currency:{select:{minorUnits:true}},
 allocations:{where:{status:'POSTED',targetType:{in:['SALES_INVOICE','PURCHASE_INVOICE']}},select:{targetDocumentNumberSnapshot:true},take:2},
 journalEntries:{take:2,select:{id:true,tenantId:true,legalEntityId:true,branchId:true,paymentId:true,status:true,sourceType:true,postingHash:true,postedAt:true,postedById:true,
  lines:{where:{ledgerAccount:{is:{isCashAccount:true}}},select:{partyAccountId:true,currencyCode:true,debitMinor:true,creditMinor:true},take:3}}}
} as const satisfies Prisma.PaymentSelect
export type HistoryCandidate=Prisma.PaymentGetPayload<{select:typeof historySelect}>
export interface HistoryIndex {id:string;partyId:string;name:string;nameForSearch:string;accountType:'RECEIVABLE'|'PAYABLE';date:string;direction:'RECEIPT'|'DISBURSEMENT';kind:PaymentHistoryKind;amountMinor:bigint;currencyCode:string;minorUnits:number;invoiceCode:string|null;receiptNumber:string|null}

export function classifyHistory(source:string|null,notes:string|null,reverses:string|null):{kind:PaymentHistoryKind;targetCode:string|null}|null{
 if(source==='SALES_INVOICE'||source==='PURCHASE_INVOICE')return reverses?null:{kind:'INVOICE',targetCode:null}
 if(source==='CUSTOMER_ACCOUNT')return reverses?null:{kind:'LEGACY',targetCode:null}
 if(source!==PARTY_SETTLEMENT_SOURCE||!notes)return null
 try{
  const s=JSON.parse(notes)
  if(s?.format!=='party-settlement-v1'||(s.purpose==='REVERSAL')!==Boolean(reverses))return null
  if(s.purpose==='REVERSAL')return {kind:'CORRECTION',targetCode:s.targetKind==='RETURN'&&typeof s.targetCode==='string'?s.targetCode:null}
  if(s.purpose==='REFUND')return s.targetKind==='RETURN'&&typeof s.targetCode==='string'?{kind:'REFUND',targetCode:s.targetCode}:null
  if(s.purpose==='LOAN'||s.purpose==='ADVANCE')return s.targetKind===null?{kind:s.purpose,targetCode:null}:null
  if(s.purpose==='SETTLE'&&(s.targetKind==='OPENING'||s.targetKind==='CREDIT'))return {kind:s.targetKind==='OPENING'?'OPENING':'SETTLEMENT',targetCode:null}
  return null
 }catch{return null}
}
// A narrow ledger check for every candidate. Full MC10 receipt proof is additionally
// checked for every returned row; totals describe the structurally matched postings.
export function indexHistoryCandidate(p:HistoryCandidate,scope:Scope):HistoryIndex|null{
 const classification=classifyHistory(p.sourceDocumentType,p.internalNotes,p.reversesPaymentId)
 const a=p.partyAccount,j=p.journalEntries[0],minorUnits=p.currency.minorUnits
 if(!classification||p.tenantId!==scope.tenantId||p.legalEntityId!==scope.legalEntityId||p.branchId!==scope.branchId||p.status!=='POSTED'||!p.party||!p.partyId||p.party.id!==p.partyId||!a||a.id!==p.partyAccountId||a.partyId!==p.partyId||a.currencyCode!==p.currencyCode||!p.postedAt||!p.postedById||p.amountMinor<=0n||p.amountMinor>9223372036854775807n||minorUnits<0||minorUnits>6||!Number.isInteger(minorUnits)||!['RECEIPT','DISBURSEMENT'].includes(p.direction)||p.journalEntries.length!==1||!j||j.tenantId!==scope.tenantId||j.legalEntityId!==scope.legalEntityId||j.branchId!==scope.branchId||j.paymentId!==p.id||j.status!=='POSTED'||j.sourceType!=='PAYMENT'||!j.postingHash||!j.postedAt||j.postedById!==p.postedById||j.lines.length!==1)return null
 if(p.sourceDocumentType==='SALES_INVOICE'||p.sourceDocumentType==='CUSTOMER_ACCOUNT'){
  if(a.accountType!=='RECEIVABLE'||p.direction!=='RECEIPT')return null
 }else if(p.sourceDocumentType==='PURCHASE_INVOICE'){
  if(a.accountType!=='PAYABLE'||p.direction!=='DISBURSEMENT')return null
 }else if(classification.kind!=='CORRECTION'){
  const settle=classification.kind==='SETTLEMENT'||classification.kind==='OPENING'
  if(p.direction!==((a.accountType==='RECEIVABLE')===settle?'RECEIPT':'DISBURSEMENT'))return null
 }
 const cash=j.lines[0]
 if(!cash||cash.partyAccountId!==null||cash.currencyCode!==p.currencyCode||(p.direction==='RECEIPT'?cash.debitMinor!==p.amountMinor||cash.creditMinor!==0n:cash.creditMinor!==p.amountMinor||cash.debitMinor!==0n))return null
 const invoice=classification.kind==='INVOICE'
 if(invoice&&(p.allocations.length!==1||!p.sourceDocumentId||!p.allocations[0].targetDocumentNumberSnapshot))return null
 const name=p.partyNameSnapshot??p.party.displayName
 return {id:p.id,partyId:p.partyId,name,nameForSearch:[name,p.party.displayName,p.party.normalizedName].join(' '),accountType:a.accountType,date:p.paymentDate.toISOString(),direction:p.direction,kind:classification.kind,amountMinor:p.amountMinor,currencyCode:p.currencyCode,minorUnits,invoiceCode:visibleInvoiceNumber(invoice?p.allocations[0].targetDocumentNumberSnapshot:classification.targetCode),receiptNumber:numericReceiptNumber(p.paymentCode)}
}
export function rowFromVerifiedHistory(index:HistoryIndex,receipt:PartySettlementReceipt,methodName:string|null):PaymentHistoryRow|null{
 const invoice=receipt.targetKind==='INVOICE'||receipt.targetKind==='RETURN'?visibleInvoiceNumber(receipt.targetCode):null
 const matchedKind=index.kind==='INVOICE'?receipt.targetKind==='INVOICE'&&(receipt.purpose==='SETTLE'||receipt.purpose==='LEGACY'):
  index.kind==='OPENING'?receipt.purpose==='SETTLE'&&receipt.targetKind==='OPENING':
  index.kind==='SETTLEMENT'?receipt.purpose==='SETTLE'&&receipt.targetKind==='CREDIT':
  index.kind==='CORRECTION'?receipt.purpose==='REVERSAL':receipt.purpose===index.kind
 if(!matchedKind||receipt.id!==index.id||receipt.partyId!==index.partyId||receipt.accountType!==index.accountType||receipt.currencyCode!==index.currencyCode||receipt.minorUnits!==index.minorUnits||receipt.date!==index.date||receipt.direction!==index.direction||receipt.amountMinor!==index.amountMinor.toString()||invoice!==index.invoiceCode)return null
 return {id:index.id,partyId:index.partyId,partyName:receipt.name,accountType:index.accountType,date:index.date,direction:index.direction,kind:index.kind,currencyCode:index.currencyCode,minorUnits:index.minorUnits,amountMinor:index.amountMinor.toString(),invoiceCode:invoice,receiptNumber:index.receiptNumber,description:receipt.description,operator:receipt.operator,methodName,beforeMinor:receipt.beforeMinor,afterMinor:receipt.afterMinor,reversed:receipt.reversed}
}
