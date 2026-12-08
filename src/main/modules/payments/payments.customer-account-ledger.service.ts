// src/main/modules/payments/payments.customer-account-ledger.service.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from '../sales/sales.permission-definitions'
import { loadInvoice, proofInclude, verifyAccountReceipt } from '../sales/sales.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { calculateCustomerAccountBalance } from '../../../shared/contracts/payments/customer-debts'
import type { DebtScope, DebtAccount, DebtReceipt } from '../../../shared/contracts/payments/customer-debts'
type Tx=Prisma.TransactionClient
const fail=():never=>{throw new RpcFault('CONFLICT')}
export async function readAccountLedger(tx:Tx,actor:SalesActor,q:DebtScope, pendingReturnInvoiceId?:string) {
  const entity={tenantId:actor.tenantId,legalEntityId:q.legalEntityId}, branch={...entity,branchId:q.branchId}
  const account=await tx.partyAccount.findFirst({where:{...entity,id:q.accountId,accountType:'RECEIVABLE',status:'ACTIVE',archivedAt:null}})
  if(!account||!account.ledgerAccountId||account.openingBalanceMinor!==0n)return fail()
  const invoices=await tx.salesInvoice.findMany({where:{...branch,customerPartyId:account.partyId,status:'POSTED',currencyTotals:{some:{currencyCode:account.currencyCode}}},select:{id:true},orderBy:[{invoiceDate:'asc'},{id:'asc'}]})
  const states:Awaited<ReturnType<typeof loadInvoice>>[]=[]
  for(const invoice of invoices){
    const state=await loadInvoice(tx,actor,{...branch,invoiceId:invoice.id},invoice.id===pendingReturnInvoiceId?async()=>0n:readVerifiedSalesReturnCredits)
    if(state.account.id!==account.id)return fail()
    states.push(state)
  }
  const rows=await tx.payment.findMany({where:{...branch,partyAccountId:account.id,sourceDocumentType:'CUSTOMER_ACCOUNT',status:{not:'CANCELLED'}},include:proofInclude,orderBy:[{paymentDate:'asc'},{id:'asc'}]})
  if(!states.length&&!rows.length)return fail()
  let paid=0n
  for(const p of rows){
    if(!verifyAccountReceipt(p,account.id,account.partyId,account.ledgerAccountId,account.currencyCode))return fail()
    try{const snap=JSON.parse(p.internalNotes??'');if(snap.format!=='customer-account-receipt-v1'||typeof snap.before!=='string'||typeof snap.after!=='string'||!/^\d+$/.test(snap.before)||!/^\d+$/.test(snap.after)||BigInt(snap.before)-BigInt(snap.after)!==p.amountMinor)return fail()}catch{return fail()}
    const j=p.journalEntries[0], fingerprint=j.postingHash
    const expected=[{resourceType:'PAYMENT',resourceId:p.id,actionCode:'SALES_RECEIPT_POST'},{resourceType:'JOURNAL_ENTRY',resourceId:j.id,actionCode:'SALES_RECEIPT_JOURNAL_POST'}]
    const proof=await tx.auditEvent.findMany({where:{...branch,outcome:'SUCCESS',isFinancialEvent:true,actorUserId:p.postedById,resourceVersionAfter:1,OR:expected},select:{resourceType:true,resourceId:true,actionCode:true,afterStateHash:true,afterSnapshot:true}})
    const hash=createHash('sha256').update(JSON.stringify({lineFingerprint:fingerprint,status:'POSTED',version:1})).digest('hex')
    if(proof.length!==2||expected.some(e=>proof.filter(x=>x.resourceType===e.resourceType&&x.resourceId===e.resourceId&&x.actionCode===e.actionCode&&x.afterStateHash===hash&&!!x.afterSnapshot&&typeof x.afterSnapshot==='object'&&!Array.isArray(x.afterSnapshot)&&x.afterSnapshot.lineFingerprint===fingerprint&&x.afterSnapshot.status==='POSTED'&&x.afterSnapshot.version===1).length!==1))return fail()
    if(await tx.refund.count({where:{...branch,originalPaymentId:p.id,status:{notIn:['CANCELLED','FAILED','REJECTED']}}})||await tx.payment.count({where:{...branch,reversesPaymentId:p.id,status:{notIn:['CANCELLED','VOIDED','FAILED']}}}))return fail()
    paid+=p.amountMinor
  }
  const balance=calculateCustomerAccountBalance(states,rows.map(p=>p.amountMinor))
  if(balance>9223372036854775807n||balance< -9223372036854775807n)return fail()
  const journal=await tx.journalLine.aggregate({where:{...entity,partyAccountId:account.id,ledgerAccountId:account.ledgerAccountId,currencyCode:account.currencyCode,entry:{...branch,status:'POSTED'}},_sum:{debitMinor:true,creditMinor:true}})
  if((journal._sum.debitMinor??0n)-(journal._sum.creditMinor??0n)!==balance)return fail()
  const party=await tx.party.findFirst({where:{tenantId:actor.tenantId,id:account.partyId},select:{displayName:true,code:true}})
  const currency=await tx.currency.findFirst({where:{code:account.currencyCode},select:{minorUnits:true}})
  if(!party||!currency)return fail()
  const receipt=(p:typeof rows[number],invoiceId:string|null):DebtReceipt=>{
    let beforeMinor:string|null=null,afterMinor:string|null=null,storeName:string|undefined,receiver:string|undefined,phone:string|undefined
    if(p.internalNotes){try{const x=JSON.parse(p.internalNotes);if(x.format==='customer-account-receipt-v1'){beforeMinor=x.before;afterMinor=x.after;storeName=x.storeName;receiver=x.receiver;phone=x.phone}}catch{ return fail() }}
    return {id:p.id,code:p.paymentCode,date:p.paymentDate.toISOString(),amountMinor:p.amountMinor.toString(),currencyCode:p.currencyCode,minorUnits:currency.minorUnits,name:p.partyNameSnapshot??party.displayName,customerCode:p.partyCodeSnapshot??party.code,description:p.description,invoiceId,beforeMinor,afterMinor,
      ...(typeof storeName === 'string' ? { storeName } : {}),
      ...(typeof receiver === 'string' ? { receiver } : {}),
      ...(typeof phone === 'string' ? { phone } : {})}
  }
  const contact=await tx.partyContact.findFirst({where:{tenantId:actor.tenantId,partyId:account.partyId,contactType:{in:['PHONE','MOBILE']},status:'ACTIVE'},orderBy:[{isPrimary:'desc'},{id:'asc'}],select:{value:true}})
  const movements=await tx.journalLine.findMany({where:{...entity,partyAccountId:account.id,ledgerAccountId:account.ledgerAccountId,currencyCode:account.currencyCode,entry:{...branch,status:'POSTED'}},select:{id:true,debitMinor:true,creditMinor:true,entry:{select:{entryCode:true,accountingDate:true,sourceType:true}}},orderBy:[{entry:{accountingDate:'asc'}},{id:'asc'}]})
  let running=0n
  const statement=movements.map(m=>{const delta=m.debitMinor-m.creditMinor;running+=delta;return {id:m.id,code:m.entry.entryCode,date:m.entry.accountingDate.toISOString(),deltaMinor:delta.toString(),balanceMinor:running.toString(),kind:m.entry.sourceType}})
  if(running!==balance)return fail()
  const view:DebtAccount={accountId:account.id,customerId:account.partyId,name:party.displayName,code:party.code,phone:contact?.value??null,statement,currencyCode:account.currencyCode,minorUnits:currency.minorUnits,balanceMinor:balance.toString(),invoiceOutstandingMinor:states.reduce((n,s)=>n+s.outstanding,0n).toString(),generalPaidMinor:paid.toString(),invoices:states.map(s=>({id:s.invoice.id,code:s.invoice.invoiceCode,date:s.invoice.invoiceDate.toISOString(),totalMinor:s.total.toString(),paidMinor:s.paid.toString(),creditedMinor:s.credited.toString(),outstandingMinor:s.outstanding.toString()})),receipts:[...rows.map(p=>receipt(p,null)),...states.flatMap(s=>s.payments.map(p=>receipt(p,s.invoice.id)))].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))}
  return {account,states,rows,balance,view}
}
