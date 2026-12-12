import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { customerDebtsService } from './payments.customer-debts.service'
import { isDebtPrint,type DebtPrint } from '../../../shared/contracts/payments/customer-debts'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { formatPrintScaled } from '../../../shared/contracts/printing/printing-document'
async function getReceipt(ctx:RpcContext,s:PrintSource){
  const q={legalEntityId:s.legalEntityId,branchId:s.branchId,paymentId:s.documentId,locale:'fa',paper:'A4'}
  if(!isDebtPrint(q))throw new RpcFault('INVALID_PAYLOAD')
  const actor=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId),db=await connectDatabase()
  const p=await db.payment.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.paymentId,status:'POSTED'},select:{partyAccountId:true}})
  if(!p?.partyAccountId)throw new RpcFault('INVALID_REQUEST')
  const detail=await customerDebtsService.detail(ctx,{legalEntityId:q.legalEntityId,branchId:q.branchId,accountId:p.partyAccountId})
  const r=detail.receipts.find(r=>r.id===q.paymentId)
  if(!r)throw new RpcFault('CONFLICT')
  return r
}
export const debtReceiptPrintProvider:PrintProvider={type:'payments.receipt',async authorize(ctx,s){await getReceipt(ctx,s)},async load(ctx,s,settings){
  const r=await getReceipt(ctx,s),l=settings.locale
  const t=l==='en'?['Payment receipt','Receipt','Customer','Date','Received','Before','After','Note','Receiver','Details','Amount','Phone','Code']:l==='ps'?['د تادیې رسید','رسید','پېرودونکی','نېټه','ترلاسه شوې','پخوانی پور','پاتې پور','یادښت','ترلاسه کوونکی','جزییات','مبلغ','شمېره','کوډ']:['رسید دریافت وجه','شماره رسید','مشتری','تاریخ','مبلغ دریافت','قرض قبلی','قرض باقی‌مانده','توضیحات','دریافت‌کننده','جزئیات','مبلغ','تلفن','کد']
  const money=(x:string|null)=>x===null?'—':formatPrintScaled(x,r.minorUnits)+' '+r.currencyCode
  return {title:t[0]!,branding:{name:r.storeName??'MetaBase',lines:[]},party:{title:t[2]!,fields:[{label:t[2]!,value:r.name},{label:t[12]!,value:r.customerCode},...(r.phone?[{label:t[11]!,value:r.phone,direction:'ltr' as const}]:[])]},metadata:{title:t[1]!,fields:[{label:t[1]!,value:r.code},{label:t[3]!,value:r.date},...(r.receiver?[{label:t[8]!,value:r.receiver}]:[])]},tables:[{title:t[9]!,columns:[{title:t[9]!,weight:2},{title:t[10]!,weight:1,align:'end',direction:'ltr'}],rows:[[t[5]!,money(r.beforeMinor)],[t[4]!,money(r.amountMinor)],[t[6]!,money(r.afterMinor)]],emptyText:'—'}],summary:{title:t[4]!,fields:[{label:t[4]!,value:money(r.amountMinor),direction:'ltr'}]},notes:r.description?[`${t[7]}: ${r.description}`]:[],signatures:[t[8]!],footer:['MetaBase']}
}}
export async function printDebtReceipt(ctx:RpcContext,q:DebtPrint){
  const {printingService}=await import('../printing/printing.service')
  const {DEFAULT_PRINT_SETTINGS}=await import('../../../shared/contracts/printing/printing-template')
  return printingService.preview(ctx,{source:{documentType:'payments.receipt',legalEntityId:q.legalEntityId,branchId:q.branchId,documentId:q.paymentId},settings:{...DEFAULT_PRINT_SETTINGS,locale:q.locale,direction:q.locale==='en'?'ltr':'rtl',paper:q.paper}})
}
