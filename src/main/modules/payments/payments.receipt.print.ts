import { visibleInvoiceNumber } from '../../../shared/contracts/payments/payment-display'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import { authorizeSensitivePayment,PAYMENTS_PERMISSIONS } from './payments.access'
import { customerDebtsService } from './payments.customer-debts.service'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { DebtPrint } from '../../../shared/contracts/payments/customer-debts'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { formatPrintScaled, formatPrintDateTime } from '../../../shared/contracts/printing/printing-document'
import { partySettlementService } from './payments.party-settlements.service'
import type { PartySettlementReceipt } from '../../../shared/contracts/payments/party-settlements'
async function getReceipt(ctx:RpcContext,s:PrintSource):Promise<PartySettlementReceipt>{
 if (!s.documentId||s.filters!==undefined) throw new RpcFault('INVALID_REQUEST')
 const q={legalEntityId:s.legalEntityId,branchId:s.branchId,paymentId:s.documentId}
 // Use the old verified receipt adapter for receipt-only users without widening their access.
 // The primary provider handles new receivable/payable settlements, corrections and purchase disbursements.
 try{return await partySettlementService.receipt(ctx,q)}catch(error){
  if(!(error instanceof RpcFault)||error.code!=='ACCESS_DENIED')throw error
  const actor=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId),db=await connectDatabase()
  const p=await db.payment.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.paymentId,status:'POSTED',direction:'RECEIPT',sourceDocumentType:{in:['CUSTOMER_ACCOUNT','SALES_INVOICE']}},select:{id:true,partyId:true,partyAccountId:true,referenceNumber:true,version:true}})
  if(!p?.partyAccountId||!p.partyId)throw error
  const detail=await customerDebtsService.detail(ctx,{legalEntityId:q.legalEntityId,branchId:q.branchId,accountId:p.partyAccountId})
  const r=detail.receipts.find(v=>v.id===p.id)
  if(!r)throw new RpcFault('CONFLICT')
  return {id:r.id,code:r.code,date:r.date,partyId:p.partyId,partyAccountId:p.partyAccountId,name:r.name,partyCode:r.customerCode,accountType:'RECEIVABLE',currencyCode:r.currencyCode,minorUnits:r.minorUnits,direction:'RECEIPT',purpose:'LEGACY',amountMinor:r.amountMinor,description:r.description,reference:p.referenceNumber,targetKind:r.invoiceId?'INVOICE':null,targetId:r.invoiceId,targetCode:r.invoiceId?detail.invoices.find(v=>v.id===r.invoiceId)?.code??null:null,beforeMinor:r.beforeMinor,afterMinor:r.afterMinor,journalId:null,reversesPaymentId:null,reversed:false,canReverse:false,storeName:r.storeName??null,operator:r.receiver??null,status:'POSTED',version:p.version}
 }
}
export const debtReceiptPrintProvider:PrintProvider={type:'payments.receipt',async authorize(ctx,s){await getReceipt(ctx,s)},async load(ctx,s,settings){
 const r=await getReceipt(ctx,s),l=settings.locale
 const t=l==='en'?['Payment receipt','Receipt','Trade party','Date','Received','Before','After','Note','Operator','Details','Amount','Reference','Code','Paid','Document','Receivable','Payable','Correction']:l==='ps'?['د تادیې رسید','رسید','سوداګریز لوری','نېټه','ترلاسه شوې','مخکینی حساب','پاتې حساب','یادښت','مسؤول','جزییات','مبلغ','مرجع','کوډ','ورکړل شوې','سند','ترلاسه کېدونکی','ورکول کېدونکی','اصلاح']:['رسید پرداخت','شماره رسید','طرف تجاری','تاریخ','مبلغ دریافت','مانده قبلی','مانده بعدی','توضیحات','مسؤول','جزئیات','مبلغ','مرجع','کد','مبلغ پرداخت','سند','طلب ما','قرض ما','اصلاح']
 const invoice=(r.targetKind==='INVOICE'||r.targetKind==='RETURN')?visibleInvoiceNumber(r.targetCode):null
 const label=r.direction==='RECEIPT'?t[4]!:t[13]!,money=(x:string|null)=>x===null?'—':formatPrintScaled(x,r.minorUnits)+' '+r.currencyCode
 return {title:`${r.purpose==='REFUND'?(l==='en'?'Return refund receipt':l==='ps'?'د بېرته ستنولو رسید':'رسید بازپرداخت برگشت'):t[0]} · ${label}`,branding:{name:r.storeName||'MetaBase',lines:[]},party:{title:t[2]!,fields:[{key:"name",label:t[2]!,value:r.name},{key:"account-type",label:t[9]!,value:r.accountType==='RECEIVABLE'?t[15]!:t[16]!}]},metadata:{title:t[1]!,fields:[{key:"number",label:t[1]!,value:r.code},{key:"date",label:t[3]!+' (UTC)',value:formatPrintDateTime(r.date),direction:'ltr'},...(invoice?[{key:"reference",label:t[14]!,value:invoice}]:[]),...(r.operator?[{key:"operator",label:t[8]!,value:r.operator}]:[])]},tables:[{key:"amounts",title:t[9]!,columns:[{key:"metric",title:t[9]!,weight:2},{key:"amount",title:t[10]!,weight:1,align:'end',direction:'ltr'}],rows:[[t[5]!,money(r.beforeMinor)],[label,money(r.amountMinor)],[t[6]!,money(r.afterMinor)]],emptyText:'—'}],summary:{title:label,fields:[{key:"amount",label,value:money(r.amountMinor),direction:'ltr'}]},notes:[...(r.description?[t[7]+': '+r.description]:[]),...(r.reversesPaymentId||r.reversed?[t[17]!]:[])],signatures:[t[8]!,t[2]!],footer:['MetaBase']}
}}
export async function printDebtReceipt(ctx:RpcContext,q:DebtPrint){
  const {printingService}=await import('../printing/printing.service')
  const {DEFAULT_PRINT_SETTINGS}=await import('../../../shared/contracts/printing/printing-template')
  return printingService.preview(ctx,{source:{documentType:'payments.receipt',legalEntityId:q.legalEntityId,branchId:q.branchId,documentId:q.paymentId},settings:{...DEFAULT_PRINT_SETTINGS,locale:q.locale,direction:q.locale==='en'?'ltr':'rtl',paper:q.paper}})
}
