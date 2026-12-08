// src/main/modules/payments/payments.receipt.print.ts
import { BrowserWindow, webContents } from 'electron'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { customerDebtsService } from './payments.customer-debts.service'
import type { DebtPrint } from '../../../shared/contracts/payments/customer-debts'
let busy=false
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export async function printDebtReceipt(ctx:RpcContext,q:DebtPrint){
  if(busy)throw new RpcFault('BUSY')
  busy=true
  let child:BrowserWindow|null=null
  try{
    const actor=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId)
    const db=await connectDatabase()
    const p=await db.payment.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.paymentId,status:'POSTED'},select:{partyAccountId:true}})
    if(!p?.partyAccountId)throw new RpcFault('INVALID_REQUEST')
    const detail=await customerDebtsService.detail(ctx,{legalEntityId:q.legalEntityId,branchId:q.branchId,accountId:p.partyAccountId})
    const r=detail.receipts.find(r=>r.id===q.paymentId)
    if(!r)throw new RpcFault('CONFLICT')
    const sender=webContents.fromId(ctx.senderId),parent=sender&&BrowserWindow.fromWebContents(sender)
    if(!sender||!parent||sender.isDestroyed()||parent.isDestroyed())throw new RpcFault('ACCESS_DENIED')
    const url=sender.getURL()
    const labels=q.locale==='en'?['Payment receipt','Receipt','Customer','Date','Received','Before','After','Note']:q.locale==='ps'?['د تادیې رسید','رسید','پېرودونکی','نېټه','ترلاسه شوې','پخوانی پور','پاتې پور','یادښت']:['رسید دریافت وجه','شماره رسید','مشتری','تاریخ','مبلغ دریافت','قرض قبلی','قرض باقی‌مانده','توضیحات']
    const money=(v:string|null)=>{if(v===null)return '—';const n=BigInt(v),scale=10n**BigInt(r.minorUnits),abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/scale).toString()+(r.minorUnits?'.'+(abs%scale).toString().padStart(r.minorUnits,'0'):'')+' '+r.currencyCode}
    const body=[r.code,r.name+' · '+r.customerCode+' · '+(r.phone??''),r.date,money(r.amountMinor),money(r.beforeMinor),money(r.afterMinor),r.description??''].map((v,i)=>'<p><b>'+esc(labels[i+1])+'</b>: '+esc(v)+'</p>').join('')
    const html='<html dir="'+(q.locale==='en'?'ltr':'rtl')+'"><meta charset="utf-8"><style>@page{margin:8mm}body{font:14px sans-serif;padding:4mm}h2{text-align:center}p{overflow-wrap:anywhere}</style><h2>MetaBase — '+esc(labels[0])+'</h2><h3>'+esc(r.storeName)+'</h3><hr>'+body+'<p>'+esc(r.receiver)+'</p>'+'</html>'
    child=new BrowserWindow({parent,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,webSecurity:true,devTools:false,partition:'debt-receipt-print'}})
    const win=child
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',e=>e.preventDefault())
    win.webContents.on('will-redirect',e=>e.preventDefault())
    await win.loadURL('data:text/html;charset=utf-8;base64,'+Buffer.from(html).toString('base64'))
    await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId)
    if(sender.isDestroyed()||parent.isDestroyed()||sender.getURL()!==url)throw new RpcFault('ACCESS_DENIED')
    return await new Promise<{status:string}>(resolve=>{
      win.once('closed',()=>resolve({status:'FAILED'}))
      win.webContents.print({silent:false,printBackground:true,pageSize:q.paper==='80mm'?{width:80000,height:200000}:q.paper},(ok,reason)=>resolve({status:ok?'SUBMITTED':/cancel/i.test(reason??'')?'CANCELLED':'FAILED'}))
    })
  }finally{if(child&&!child.isDestroyed())child.destroy();busy=false}
}
