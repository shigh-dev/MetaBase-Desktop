// src/main/modules/payments/payments.customer-account-ledger.service.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from '../sales/sales.permission-definitions'
import { loadInvoice, proofInclude, verifyAccountReceipt } from '../sales/sales.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { verifyPartyOpening } from '../parties/parties.opening.integrity'
import { partyProofInclude,verifyPartySettlement } from './payments.party-settlements.integrity'
import { verifiedCorrection } from './payments.party-allocation.service'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { calculateCustomerAccountBalance } from '../../../shared/contracts/payments/customer-debts'
import type { DebtScope, DebtAccount, DebtReceipt } from '../../../shared/contracts/payments/customer-debts'
type Tx=Prisma.TransactionClient
const fail=():never=>{throw new RpcFault('CONFLICT')}
export async function readAccountLedger(tx:Tx,actor:SalesActor,q:DebtScope) {
  const entity={tenantId:actor.tenantId,legalEntityId:q.legalEntityId}, branch={...entity,branchId:q.branchId}
  const account=await tx.partyAccount.findFirst({where:{...entity,id:q.accountId,accountType:'RECEIVABLE',status:'ACTIVE',archivedAt:null}})
  if(!account||!account.ledgerAccountId||account.openingBalanceMinor!==0n)return fail()
  const invoices=await tx.salesInvoice.findMany({where:{...branch,customerPartyId:account.partyId,status:'POSTED',currencyTotals:{some:{currencyCode:account.currencyCode}}},select:{id:true},orderBy:[{invoiceDate:'asc'},{id:'asc'}]})
  const states:Awaited<ReturnType<typeof loadInvoice>>[]=[]
  for(const invoice of invoices){
    const state=await loadInvoice(tx,actor,{...branch,invoiceId:invoice.id},readVerifiedSalesReturnCredits)
    if(state.account.id!==account.id)return fail()
    states.push(state)
  }
  const rows=await tx.payment.findMany({where:{...branch,partyAccountId:account.id,sourceDocumentType:'CUSTOMER_ACCOUNT',status:{not:'CANCELLED'}},include:proofInclude,orderBy:[{paymentDate:'asc'},{id:'asc'}]})

  let paid=0n
  const evidenceFor=(p:typeof rows[number])=>[
    {resourceType:'PAYMENT',resourceId:p.id,actionCode:'SALES_RECEIPT_POST'},
    {resourceType:'JOURNAL_ENTRY',resourceId:p.journalEntries[0].id,actionCode:'SALES_RECEIPT_JOURNAL_POST'}
  ]
  const evidenceKey=(actorUserId:string|null,e:{resourceType:string;resourceId:string;actionCode:string})=>
    JSON.stringify([actorUserId,e.resourceType,e.resourceId,e.actionCode])
  for(const p of rows){
    if(!verifyAccountReceipt(p,account.id,account.partyId,account.ledgerAccountId,account.currencyCode))return fail()
    try{const snap=JSON.parse(p.internalNotes??'');if(snap.format!=='customer-account-receipt-v1'||typeof snap.before!=='string'||typeof snap.after!=='string'||!/^\d+$/.test(snap.before)||!/^\d+$/.test(snap.after)||BigInt(snap.before)-BigInt(snap.after)!==p.amountMinor)return fail()}catch{return fail()}
    paid+=p.amountMinor
  }
  for(let offset=0;offset<rows.length;offset+=32){
    const batch=rows.slice(offset,offset+32),ids=batch.map(p=>p.id)
    const predicates=batch.flatMap(p=>evidenceFor(p).map(e=>({...e,actorUserId:p.postedById})))
    const proof=await tx.auditEvent.findMany({where:{...branch,outcome:'SUCCESS',isFinancialEvent:true,resourceVersionAfter:1,OR:predicates},select:{actorUserId:true,resourceType:true,resourceId:true,actionCode:true,afterStateHash:true,afterSnapshot:true},take:predicates.length+1})
    if(proof.length!==predicates.length)return fail()
    const byKey=new Map(proof.map(e=>[evidenceKey(e.actorUserId,e),e]))
    if(byKey.size!==predicates.length)return fail()
    for(const p of batch){
      const fingerprint=p.journalEntries[0].postingHash
      const hash=createHash('sha256').update(JSON.stringify({lineFingerprint:fingerprint,status:'POSTED',version:1})).digest('hex')
      if(evidenceFor(p).some(e=>{const x=byKey.get(evidenceKey(p.postedById,e));return !(x&&x.afterStateHash===hash&&!!x.afterSnapshot&&typeof x.afterSnapshot==='object'&&!Array.isArray(x.afterSnapshot)&&x.afterSnapshot.lineFingerprint===fingerprint&&x.afterSnapshot.status==='POSTED'&&x.afterSnapshot.version===1)}))return fail()
    }
    if(await tx.refund.findFirst({where:{...branch,originalPaymentId:{in:ids},status:{notIn:['CANCELLED','FAILED','REJECTED']}},select:{id:true}})||await tx.payment.findFirst({where:{...branch,reversesPaymentId:{in:ids},status:{notIn:['CANCELLED','VOIDED','FAILED']}},select:{id:true}}))return fail()
  }
  const legacyBalance=calculateCustomerAccountBalance(states,rows.map(p=>p.amountMinor))
  const openings=await tx.partyOpening.findMany({where:{...branch,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode},take:10001})
  if(openings.length>10000)return fail()
  let openingNet=0n
  for(const row of openings){await verifyPartyOpening(tx,row);openingNet+=(row.reversesOpeningId?-1n:1n)*row.amountMinor;const {readPaperReturnCredits}=await import('../trade-returns/trade-returns.integrity');openingNet-=await readPaperReturnCredits(tx,branch,row.id)}
  const partyPayments=await tx.payment.findMany({where:{...branch,partyAccountId:account.id,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,status:'POSTED'},include:partyProofInclude,take:10001})
  if(partyPayments.length>10000)return fail()
  let partyNet=0n
  for(const p of partyPayments){await verifyPartySettlement(tx,p,account);if(p.reversesPaymentId)await verifiedCorrection(tx,branch,p,account);partyNet+=(p.direction==='RECEIPT'?-1n:1n)*p.amountMinor}
  const balance=legacyBalance+openingNet+partyNet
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
  return {account,states,rows,balance,legacyBalance,view}
}
