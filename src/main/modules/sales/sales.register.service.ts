// src/main/modules/sales/sales.register.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation,SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizePartiesOperation,PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeAccounting,ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { verifySalesScope } from './sales.orders.eligibility'
import { verifyPostedSalesJournal } from './sales.invoices.posting'
import { isSalesRegisterQuery } from '../../../shared/contracts/sales/sales-register'
import type { SalesRegisterQuery,SalesRegisterPage,SalesRegisterRow } from '../../../shared/contracts/sales/sales-register'

import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'

export const salesRegisterService={async list(context:RpcContext,q:SalesRegisterQuery):Promise<SalesRegisterPage>{
 if(!isSalesRegisterQuery(q))throw new RpcFault('INVALID_PAYLOAD')
 const actor=await authorizeSalesOperation(context,SALES_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId)
 const others=await Promise.all([authorizePartiesOperation(context,PARTIES_PERMISSIONS.VIEW),authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW),authorizeAccounting(context,ACCOUNTING_PERMISSIONS.JOURNALS_VIEW,q.legalEntityId)])
 if(others.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.membershipId!==actor.membershipId||a.deviceId!==actor.deviceId||a.sessionId!==actor.sessionId))throw new RpcFault('ACCESS_DENIED')
 const db=await connectDatabase()
 return db.$transaction(async tx=>{
  await verifySalesScope(tx,actor,q.legalEntityId,q.branchId)
  const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
  const start=q.from?new Date(q.from+'T00:00:00.000Z'):null,end=q.to?new Date(q.to+'T00:00:00.000Z'):null
  if(end)end.setUTCDate(end.getUTCDate()+1)
  const search=q.search.trim()
  const where={...scope,status:'POSTED' as const,postedAt:{not:null,...(start?{gte:start}:{}),...(end?{lt:end}:{})},...(search?{OR:[{invoiceCode:{contains:search}},{customerNameSnapshot:{contains:search}}]}:{})}
  const [rows,total]=await Promise.all([tx.salesInvoice.findMany({where,include:{lines:true,currencyTotals:true},orderBy:[{postedAt:'desc'},{id:'desc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.salesInvoice.count({where})])
  const items:SalesRegisterRow[]=[]
  for(const invoice of rows){
   if(!invoice.postedAt)throw new RpcFault('CONFLICT')
   const [returnCount,postedReturnCount]=await Promise.all([tx.salesReturn.count({where:{...scope,originalSalesInvoiceId:invoice.id,status:{notIn:['CANCELLED','VOIDED']}}}),tx.salesReturn.count({where:{...scope,originalSalesInvoiceId:invoice.id,status:'POSTED'}})])
   const base={id:invoice.id,invoiceCode:invoice.invoiceCode,customerName:invoice.customerNameSnapshot,postedAt:invoice.postedAt.toISOString(),returnCount,postedReturnCount}
   const invalid:SalesRegisterRow={...base,verified:false,currencyCode:null,minorUnits:null,revenueMinor:null,costMinor:null,netRevenueMinor:null,netCostMinor:null}
   if(!await verifyPostedSalesJournal(tx,actor,invoice)){items.push(invalid);continue}
   const journal=await tx.journalEntry.findFirst({where:{...scope,salesInvoiceId:invoice.id,status:'POSTED',sourceType:'SALES_INVOICE'},include:{lines:true}})
   const currency=journal?.baseCurrencyCode
   if(currency!=='AFN'&&currency!=='USD'){items.push(invalid);continue}
   const units=await tx.currency.findFirst({where:{code:currency},select:{minorUnits:true}})
   const revenue=journal?.lines.find(l=>l.lineKey==='REVENUE')?.creditMinor,cost=journal?.lines.find(l=>l.lineKey==='COST_OF_GOODS_SOLD')?.debitMinor
   if(!units||units.minorUnits<0||units.minorUnits>6||revenue===undefined||cost===undefined||revenue<0n||cost<0n){items.push(invalid);continue}
   let credited=0n,returnedCost=0n
   if(postedReturnCount>0){
    try{
     credited=await readVerifiedSalesReturnCredits(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:invoice.id})
     const doc=await tx.salesReturn.findFirst({where:{...scope,originalSalesInvoiceId:invoice.id,status:'POSTED'},select:{id:true}})
     if(!doc)throw new RpcFault('CONFLICT')
     const reverse=await tx.journalEntry.findFirst({where:{...scope,salesReturnId:doc.id,sourceType:'SALES_RETURN',status:'POSTED'},include:{lines:true}})
     const value=reverse?.lines.find(l=>l.lineKey==='INVENTORY')?.debitMinor
     if(value===undefined||reverse?.baseCurrencyCode!==currency||credited<=0n||credited>revenue||value<0n||value>cost)throw new RpcFault('CONFLICT')
     returnedCost=value
    }catch(e:unknown){if(e instanceof RpcFault && e.code==='CONFLICT'){items.push(invalid);continue}throw e}
   }
   items.push({...base,verified:true,currencyCode:currency,minorUnits:units.minorUnits,revenueMinor:revenue.toString(),costMinor:cost.toString(),netRevenueMinor:(revenue-credited).toString(),netCostMinor:(cost-returnedCost).toString()})
  }
  return {legalEntityId:q.legalEntityId,branchId:q.branchId,page:q.page,pageSize:q.pageSize,total,items}
 })
}}
