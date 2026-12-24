import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { Prisma } from '../../../../generated/prisma/client'
import { PARTY_SETTLEMENT_SOURCE,matchesSettlementBalance,type PartySettlementAccountQuery,type PartySettlementAccounts,type PartySettlementHistoryQuery,type PartySettlementHistory,type PartySettlementReceipt,type PartySettlementTargetQuery,type PartySettlementTargets } from '../../../shared/contracts/payments/party-settlements'
import { readPartyFinancialAccounts } from '../parties/parties.financial-account.service'
import { loadInvoice as salesInvoice,verifyAccountReceipt } from '../sales/sales.settlement.service'
import { loadInvoice as purchaseInvoice } from '../purchasing/purchasing.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { readAllocationTarget,verifiedCorrection } from './payments.party-allocation.service'
import { partyProofInclude,verifyPartySettlement,readSettlementAccount,fail,type Scope,type Tx,type PartyPaymentProof } from './payments.party-settlements.integrity'
import { receiptFromProof } from './payments.party-settlements.posting'
// Filter verified financial values before applying the requested page. The
// bounded database reads keep parameter counts and memory use independent of
// the total number of accounts/invoices. All reads share the caller transaction.
async function filteredPage<R,T>(q:{page:number;pageSize:number},read:(skip:number,take:number)=>Promise<readonly R[]>,map:(rows:readonly R[])=>Promise<readonly T[]>):Promise<{page:number;pageSize:number;total:number;items:T[]}>{
 const items:T[]=[],start=(q.page-1)*q.pageSize,batchSize=100
 let total=0
 for(let skip=0;;skip+=batchSize){
  const rows=await read(skip,batchSize)
  if(!rows.length)break
  for(const row of await map(rows)){
   if(total>=start&&items.length<q.pageSize)items.push(row)
   total++
  }
  if(rows.length<batchSize)break
 }
 return {page:q.page,pageSize:q.pageSize,total,items}
}
export async function readPartySettlementDirectory(tx:Tx,scope:Scope,q:PartySettlementAccountQuery):Promise<PartySettlementAccounts>{
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const where:Prisma.PartyAccountWhereInput={...entity,...(q.accountId?{id:q.accountId}:{}),...(q.partyId?{partyId:q.partyId}:{}),...(q.accountType==='ALL'?{}:{accountType:q.accountType}),...(q.invoiceId?{journalLines:{some:{entry:{...scope,status:'POSTED',...(q.accountType==='RECEIVABLE'?{salesInvoiceId:q.invoiceId}:{purchaseInvoiceId:q.invoiceId})}}}}:{}),party:{is:{tenantId:scope.tenantId,mergedIntoPartyId:null,archivedAt:null,...(q.role==='ALL'?{}:{roles:{some:{roleType:q.role,status:'ACTIVE',archivedAt:null}}}),...(q.search?{OR:[{displayName:{contains:q.search}},{code:{contains:q.search}},{normalizedName:{contains:q.search.toLowerCase()}}]}:{})}}}
 const filter=q.balanceFilter??'ALL'
 const read=(skip:number,take:number)=>tx.partyAccount.findMany({where,include:{party:{select:{displayName:true,code:true}},currency:{select:{minorUnits:true}}},orderBy:[{party:{displayName:'asc'}},{partyId:'asc'},{currencyCode:'asc'},{accountType:'asc'},{id:'asc'}],skip,take})
 const map=async(rows:readonly Awaited<ReturnType<typeof read>>[number][])=>{
  if(!rows.length)return []
  const accounts=await readPartyFinancialAccounts(tx,scope,[...new Set(rows.map(r=>r.partyId))])
  const history=filter==='HISTORY'?await tx.journalLine.groupBy({by:['partyAccountId'],where:{...entity,partyAccountId:{in:rows.map(r=>r.id)},entry:{...scope,status:{in:['POSTED','REVERSED']}}}}):[]
  const known=new Set(history.map(r=>r.partyAccountId))
  const items:PartySettlementAccounts['items'][number][]=[]
  for(const row of rows){
   const summary=accounts.get(row.partyId)?.find(a=>a.id===row.id)
   if(!summary)return fail()
   if(!matchesSettlementBalance(filter,summary.balanceMinor,known.has(row.id)))continue
   items.push({id:row.id,partyId:row.partyId,partyName:row.party.displayName,partyCode:row.party.code,accountCode:row.accountCode,accountType:row.accountType,currencyCode:row.currencyCode,minorUnits:row.currency.minorUnits,balanceMinor:summary.balanceMinor,openingMinor:summary.openingMinor,status:row.status})
  }
  return items
 }
 if(filter==='ALL'){
  const total=await tx.partyAccount.count({where})
  const items=await map(await read((q.page-1)*q.pageSize,q.pageSize))
  return {page:q.page,pageSize:q.pageSize,total,items}
 }
 return filteredPage(q,read,map)
}
export async function readPartySettlementTargets(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PartySettlementTargetQuery):Promise<PartySettlementTargets>{
 const {account}=await readSettlementAccount(tx,scope,q.accountId)
 type Target=PartySettlementTargets['items'][number]
 const page=async(read:(skip:number,take:number)=>Promise<readonly {id:string}[]>,load:(id:string)=>Promise<Target>)=>filteredPage(q,read,async rows=>{
  const items:Target[]=[]
  for(const row of rows){
   const item=await load(row.id)
   if(item.verified&&BigInt(item.outstandingMinor)>0n)items.push(item)
  }
  return items
 })
 if(q.kind==='OPENING'){
  const where={...scope,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode,accountType:account.accountType,reversesOpeningId:null,reversedBy:null}
  return page((skip,take)=>tx.partyOpening.findMany({where,select:{id:true},orderBy:[{paperDate:'desc'},{id:'desc'}],skip,take}),async id=>(await readAllocationTarget(tx,scope,account,'OPENING',id,true)).view)
 }
 if(q.kind==='CREDIT'){
  const where={...scope,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,status:'POSTED' as const,reversesPaymentId:null,direction:account.accountType==='RECEIVABLE'?'DISBURSEMENT' as const:'RECEIPT' as const,allocatedAmountMinor:0n,sourceDocumentId:account.id}
  return page((skip,take)=>tx.payment.findMany({where,select:{id:true},orderBy:[{paymentDate:'desc'},{id:'desc'}],skip,take}),async id=>(await readAllocationTarget(tx,scope,account,'CREDIT',id,true)).view)
 }
 const ref={legalEntityId:scope.legalEntityId,branchId:scope.branchId}
 if(account.accountType==='RECEIVABLE'){
  const where={...scope,...(q.invoiceId?{id:q.invoiceId}:{}),customerPartyId:account.partyId,status:'POSTED' as const,currencyTotals:{some:{currencyCode:account.currencyCode}}}
  return page((skip,take)=>tx.salesInvoice.findMany({where,select:{id:true},orderBy:[{invoiceDate:'desc'},{id:'desc'}],skip,take}),async id=>{
   const s=await salesInvoice(tx,actor,{...ref,invoiceId:id},readVerifiedSalesReturnCredits)
   if(s.account.id!==account.id)return fail()
   return {id,kind:q.kind,code:s.invoice.invoiceCode,date:s.invoice.invoiceDate.toISOString(),description:null,amountMinor:s.total.toString(),outstandingMinor:(q.kind==='RETURN'?s.customerCredit:s.outstanding).toString(),verified:true}
  })
 }
 const where={...scope,...(q.invoiceId?{id:q.invoiceId}:{}),supplierPartyId:account.partyId,status:'POSTED' as const,journalEntries:{some:{status:'POSTED' as const,lines:{some:{partyAccountId:account.id,currencyCode:account.currencyCode}}}}}
 return page((skip,take)=>tx.purchaseInvoice.findMany({where,select:{id:true},orderBy:[{invoiceDate:'desc'},{id:'desc'}],skip,take}),async id=>{
  const s=await purchaseInvoice(tx,actor,{...ref,invoiceId:id})
  if(s.account.id!==account.id)return fail()
  return {id,kind:q.kind,code:s.invoice.invoiceCode,date:s.invoice.invoiceDate.toISOString(),description:null,amountMinor:s.total.toString(),outstandingMinor:(q.kind==='RETURN'?s.supplierCredit:s.outstanding).toString(),verified:true}
 })
}
export interface InvoiceReceiptSnapshot {format:'party-invoice-settlement-v1';requestHash:string;before:string;after:string;reference:string;storeName:string;operator:string}
export function parseInvoiceReceiptSnapshot(v:string|null):InvoiceReceiptSnapshot|null{
 if(!v)return null
 try{const x=JSON.parse(v);if(x.format==='party-invoice-settlement-v1'&&typeof x.requestHash==='string'&&/^[a-f0-9]{64}$/.test(x.requestHash)&&typeof x.before==='string'&&typeof x.after==='string'&&/^-?\d{1,19}$/.test(x.before)&&/^-?\d{1,19}$/.test(x.after)&&typeof x.reference==='string'&&typeof x.storeName==='string'&&typeof x.operator==='string')return x}catch{}
 return null
}
export async function readPaymentReceipt(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,p:PartyPaymentProof):Promise<PartySettlementReceipt>{
 if(!p.partyAccountId||!p.partyId||p.status!=='POSTED')return fail()
 const {account}=await readSettlementAccount(tx,scope,p.partyAccountId)
 if(account.partyId!==p.partyId||account.currencyCode!==p.currencyCode)return fail()
 if(p.sourceDocumentType===PARTY_SETTLEMENT_SOURCE){
  const s=await verifyPartySettlement(tx,p,account)
  if(s.targetKind==='RETURN'&&s.targetId)await (await import('./payments.return-refund.service')).readReturnRefundTarget(tx,actor,scope,account,s.targetId)
  if(p.reversesPaymentId)await verifiedCorrection(tx,scope,p,account)
  const reversals=await tx.payment.findMany({where:{tenantId:scope.tenantId,reversesPaymentId:p.id,status:{notIn:['FAILED','CANCELLED','VOIDED']}},include:partyProofInclude,take:2})
  if(reversals.length>1)return fail()
  if(reversals[0])await verifiedCorrection(tx,scope,reversals[0],account)
  let result=receiptFromProof(p,s,!!reversals.length)
  if(result.canReverse&&(s.purpose==='LOAN'||s.purpose==='ADVANCE')){
   const loan=await readAllocationTarget(tx,scope,account,'CREDIT',p.id)
   if(loan.outstanding!==loan.total)result={...result,canReverse:false}
  }
  return result
 }
 const j=p.journalEntries[0]
 if(!p.postedAt||!p.postedById||p.amountMinor<=0n||p.journalEntries.length!==1||!j||j.status!=='POSTED'||j.paymentId!==p.id||j.branchId!==scope.branchId||j.tenantId!==scope.tenantId||j.legalEntityId!==scope.legalEntityId||!j.postingHash)return fail()
 if(p.sourceDocumentType==='SALES_INVOICE'&&p.sourceDocumentId){
  const s=await salesInvoice(tx,actor,{legalEntityId:scope.legalEntityId,branchId:scope.branchId,invoiceId:p.sourceDocumentId},readVerifiedSalesReturnCredits)
  if(s.account.id!==account.id||!s.payments.some(x=>x.id===p.id))return fail()
 }else if(p.sourceDocumentType==='PURCHASE_INVOICE'&&p.sourceDocumentId){
  const s=await purchaseInvoice(tx,actor,{legalEntityId:scope.legalEntityId,branchId:scope.branchId,invoiceId:p.sourceDocumentId})
  if(s.account.id!==account.id||!s.payments.some(x=>x.id===p.id))return fail()
 }else if(p.sourceDocumentType==='CUSTOMER_ACCOUNT'){
  if(!account.ledgerAccountId||!verifyAccountReceipt(p,account.id,account.partyId,account.ledgerAccountId,p.currencyCode))return fail()
 }else return fail()
 const current=parseInvoiceReceiptSnapshot(p.internalNotes)
 let before:string|null=current?.before??null,after:string|null=current?.after??null,storeName:string|null=current?.storeName??null,operator:string|null=current?.operator??null
 if(!current&&p.sourceDocumentType==='CUSTOMER_ACCOUNT'){
  try{const x=JSON.parse(p.internalNotes??'');if(x.format==='customer-account-receipt-v1'&&typeof x.before==='string'&&typeof x.after==='string'&&BigInt(x.before)-BigInt(x.after)===p.amountMinor){before=x.before;after=x.after;storeName=typeof x.storeName==='string'?x.storeName:null;operator=typeof x.receiver==='string'?x.receiver:null}else return fail()}catch{return fail()}
 }
 if(current&&BigInt(current.before)-BigInt(current.after)!==p.amountMinor)return fail()
 const invoice=p.sourceDocumentType==='SALES_INVOICE'||p.sourceDocumentType==='PURCHASE_INVOICE'
 return {id:p.id,code:p.paymentCode,date:p.paymentDate.toISOString(),partyId:account.partyId,partyAccountId:account.id,name:p.partyNameSnapshot??account.party.displayName,partyCode:p.partyCodeSnapshot??account.party.code,accountType:account.accountType,currencyCode:account.currencyCode,minorUnits:account.currency.minorUnits,direction:p.direction,purpose:current?'SETTLE':'LEGACY',amountMinor:p.amountMinor.toString(),description:p.description,reference:current?.reference??p.referenceNumber,targetKind:invoice?'INVOICE':null,targetId:invoice?p.sourceDocumentId:null,targetCode:p.allocations[0]?.targetDocumentNumberSnapshot??null,beforeMinor:before,afterMinor:after,journalId:j.id,reversesPaymentId:null,reversed:false,canReverse:false,storeName,operator,status:'POSTED',version:p.version}
}
export async function readPartySettlementHistory(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PartySettlementHistoryQuery):Promise<PartySettlementHistory>{
 const {account}=await readSettlementAccount(tx,scope,q.accountId)
 const where={...scope,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode,status:'POSTED' as const,sourceDocumentType:{in:[PARTY_SETTLEMENT_SOURCE,'SALES_INVOICE','PURCHASE_INVOICE','CUSTOMER_ACCOUNT']}}
 const [rows,total]=await Promise.all([tx.payment.findMany({where,include:partyProofInclude,orderBy:[{paymentDate:'desc'},{id:'desc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.payment.count({where})])
 const items:PartySettlementReceipt[]=[]
 for(const p of rows)items.push(await readPaymentReceipt(tx,actor,scope,p))
 return {items,total,page:q.page,pageSize:q.pageSize}
}
