import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { isPaymentHistoryQuery,isPaymentHistoryPartyQuery,isPaymentHistoryReportQuery,PAYMENT_HISTORY_REPORT_LIMIT,type PaymentHistoryReport,type PaymentHistoryQuery,type PaymentHistoryResult,type PaymentHistoryPartyQuery,type PaymentHistoryParties,type PaymentHistoryTotal,type PaymentHistoryRow } from '../../../shared/contracts/payments/payment-history'
import { withPaymentHistoryScope } from './payments.history.access'
import { HISTORY_SOURCES,historySelect,indexHistoryCandidate,rowFromVerifiedHistory,type HistoryIndex } from './payments.history.model'
import { partyProofInclude,type Tx,type Scope } from './payments.party-settlements.integrity'
import { readPaymentReceipt } from './payments.party-statement.service'

const fail=():never=>{throw new RpcFault('CONFLICT')}
const BATCH_SIZE=250
export function historySearchKey(value:string):string{
 return value.normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)>0x06ef?c.charCodeAt(0)-0x06f0:c.charCodeAt(0)-0x0660)).trim()
}
export function matchesHistoryIndex(q:PaymentHistoryQuery,index:HistoryIndex):boolean{
 if(q.kind!=='ALL'&&index.kind!==q.kind)return false
 const search=historySearchKey(q.search)
 return !search||[index.nameForSearch,index.invoiceCode??'',index.receiptNumber??''].some(s=>historySearchKey(s).includes(search))
}
type TotalAccumulator={currencyCode:string;minorUnits:number;received:bigint;paid:bigint;count:number}
export function accumulateHistoryTotal(totals:Map<string,TotalAccumulator>,r:HistoryIndex):void{
 const total=totals.get(r.currencyCode)??{currencyCode:r.currencyCode,minorUnits:r.minorUnits,received:0n,paid:0n,count:0}
 if(total.minorUnits!==r.minorUnits)fail()
 if(r.direction==='RECEIPT')total.received+=r.amountMinor
 else total.paid+=r.amountMinor
 total.count++
 totals.set(r.currencyCode,total)
}
export function serializeHistoryTotals(totals:Map<string,TotalAccumulator>):PaymentHistoryTotal[]{
 return [...totals.values()].sort((a,b)=>a.currencyCode.localeCompare(b.currencyCode)).map(t=>({currencyCode:t.currencyCode,minorUnits:t.minorUnits,receivedMinor:t.received.toString(),paidMinor:t.paid.toString(),netMinor:(t.received-t.paid).toString(),count:t.count}))
}
export function historyDateBounds(q:Pick<PaymentHistoryQuery,'fromUtc'|'toUtcExclusive'>){
 return {...(q.fromUtc?{gte:new Date(q.fromUtc)}:{}),...(q.toUtcExclusive?{lt:new Date(q.toUtcExclusive)}:{})}
}
export function historyPaymentWhere(scope:Scope,q:PaymentHistoryQuery):Prisma.PaymentWhereInput{
 return {...scope,status:{in:['POSTED','REVERSED']},
  OR:[{partyId:{not:null}},{partyAccountId:{not:null}}],
  ...(q.partyId?{partyId:q.partyId}:{}),...(q.currencyCode?{currencyCode:q.currencyCode}:{}),
  ...(q.direction==='ALL'?{}:{direction:q.direction}),
  ...(q.fromUtc||q.toUtcExclusive?{paymentDate:historyDateBounds(q)}:{})}
}
function sortHistory(q:PaymentHistoryQuery):Prisma.PaymentOrderByWithRelationInput[]{
 const order=q.sort.endsWith('_ASC')?'asc':'desc'
 return q.sort.startsWith('AMOUNT_')?[{amountMinor:order},{paymentDate:'desc'},{id:'desc'}]:[{paymentDate:order},{id:order}]
}
// Every scan uses one serializable snapshot. Basic filters and stable ordering
// are pushed to Prisma; normalized search, classification and exact BigInt totals
// use bounded batches. No OFFSET scan or full proof graph for the entire history.
export async function readPaymentHistory(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PaymentHistoryQuery,reportMode=false):Promise<PaymentHistoryResult>{
 const where=historyPaymentWhere(scope,q),orderBy=sortHistory(q)
 const totals=new Map<string,TotalAccumulator>(),selected:HistoryIndex[]=[]
 const start=reportMode?0:(q.page-1)*q.pageSize,limit=reportMode?PAYMENT_HISTORY_REPORT_LIMIT:q.pageSize
 let total=0,excludedCount=0,cursor:string|undefined
 for(;;){
  const rows=await tx.payment.findMany({where,orderBy,select:historySelect,take:BATCH_SIZE,...(cursor?{cursor:{id:cursor},skip:1}:{})})
  if(!rows.length)break
  for(const p of rows){
   const index=indexHistoryCandidate(p,scope)
   if(!index){excludedCount++;continue}
   if(!matchesHistoryIndex(q,index))continue
   if(total>=start&&selected.length<limit)selected.push(index)
   total++
   if(reportMode&&total>limit)throw new RpcFault('UNAVAILABLE')
   accumulateHistoryTotal(totals,index)
  }
  if(rows.length<BATCH_SIZE)break
  const next=rows[rows.length-1]?.id
  if(!next||next===cursor)return fail()
  cursor=next
 }
 // MC10 return refunds are posted as Payment records. A separate historical Refund
 // without a supported execution payment needs review, never a duplicate sum.
 // These are scope-level warnings; a free-text search cannot reliably classify them.
 excludedCount+=await tx.refund.count({where:{...scope,status:'POSTED',
  ...(q.partyId?{partyId:q.partyId}:{}),...(q.currencyCode?{currencyCode:q.currencyCode}:{}),
  ...(q.direction==='ALL'?{}:{direction:q.direction}),...(q.fromUtc||q.toUtcExclusive?{refundDate:historyDateBounds(q)}:{}),
  OR:[{executionPaymentId:null},{executionPayment:{is:{OR:[{status:{not:'POSTED'}},{sourceDocumentType:null},{sourceDocumentType:{notIn:[...HISTORY_SOURCES]}},{partyId:null},{partyAccountId:null}]}}}]
 }})
 const items:PaymentHistoryRow[]=[]
 for(let offset=0;offset<selected.length;offset+=100){
  const batch=selected.slice(offset,offset+100)
  const rows=await tx.payment.findMany({where:{...scope,status:'POSTED',id:{in:batch.map(p=>p.id)}},include:partyProofInclude})
  const map=new Map(rows.map(p=>[p.id,p]))
  const operatorIds=[...new Set(rows.flatMap(p=>p.postedById?[p.postedById]:[]))]
  const users=operatorIds.length?await tx.user.findMany({where:{id:{in:operatorIds}},select:{id:true,username:true}}):[]
  const operators=new Map(users.map(u=>[u.id,u.username]))
  for(const index of batch){
   const p=map.get(index.id)
   if(!p)return fail()
   const receipt=await readPaymentReceipt(tx,actor,scope,p)
   const item=rowFromVerifiedHistory(index,receipt,p.paymentMethodNameSnapshot)
   if(!item)return fail()
   items.push({...item,operator:item.operator??(p.postedById?operators.get(p.postedById)??null:null)})
  }
 }
 const currencies=await tx.payment.groupBy({by:['currencyCode'],where:{...scope,status:{in:['POSTED','REVERSED']},OR:[{partyId:{not:null}},{partyAccountId:{not:null}}]},orderBy:{currencyCode:'asc'}})
 return {items,total,page:q.page,pageSize:q.pageSize,totals:serializeHistoryTotals(totals),currencyOptions:currencies.map(c=>c.currencyCode),excludedCount}
}
export async function readPaymentHistoryParties(tx:Tx,scope:Scope,q:PaymentHistoryPartyQuery):Promise<PaymentHistoryParties>{
 // Include historical/archived customers and suppliers. Never query parties
 // outside the authorized branch's actual posted financial records.
 const where:Prisma.PartyWhereInput={tenantId:scope.tenantId,
  OR:[{payments:{some:{...scope,status:{in:['POSTED','REVERSED']}}}},{refunds:{some:{...scope,status:'POSTED'}}}],
  ...(q.search?{AND:[{OR:[{displayName:{contains:q.search}},{normalizedName:{contains:historySearchKey(q.search)}}]}]}:{})}
 const [rows,total]=await Promise.all([
  tx.party.findMany({where,select:{id:true,displayName:true},orderBy:[{displayName:'asc'},{id:'asc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),
  tx.party.count({where})
 ])
 return {items:rows.map(p=>({id:p.id,name:p.displayName})),total,page:q.page,pageSize:q.pageSize}
}
export const paymentHistoryService={
 async list(ctx:RpcContext,q:PaymentHistoryQuery):Promise<PaymentHistoryResult>{
  if(!isPaymentHistoryQuery(q))throw new RpcFault('INVALID_PAYLOAD')
  return withPaymentHistoryScope(ctx,q,(tx,actor,scope)=>readPaymentHistory(tx,actor,scope,q))
 },
 async report(ctx:RpcContext,q:PaymentHistoryQuery):Promise<PaymentHistoryReport>{
  if(!isPaymentHistoryReportQuery(q))throw new RpcFault('INVALID_PAYLOAD')
  return withPaymentHistoryScope(ctx,q,async(tx,actor,scope)=>{
   const result=await readPaymentHistory(tx,actor,scope,q,true)
   const party=q.partyId?await tx.party.findFirst({where:{tenantId:scope.tenantId,id:q.partyId,OR:[{payments:{some:{...scope,status:{in:['POSTED','REVERSED']}}}},{refunds:{some:{...scope,status:'POSTED'}}}]},select:{displayName:true}}):null
   const [entity,branch]=await Promise.all([
    tx.legalEntity.findFirst({where:{tenantId:scope.tenantId,id:scope.legalEntityId},select:{name:true}}),
    tx.branch.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,id:scope.branchId},select:{name:true}})
   ])
   if(!entity||!branch)return fail()
   const report:PaymentHistoryReport={entityName:entity.name,branchName:branch.name,generatedAt:new Date().toISOString(),total:result.total,totals:result.totals,excludedCount:result.excludedCount,partyName:party?.displayName??null,items:result.items.map(({partyName,accountType,date,direction,kind,currencyCode,minorUnits,amountMinor,invoiceCode,receiptNumber,reversed})=>({partyName,accountType,date,direction,kind,currencyCode,minorUnits,amountMinor,invoiceCode,receiptNumber,reversed}))}
   if(Buffer.byteLength(JSON.stringify(report),'utf8')>220000)throw new RpcFault('UNAVAILABLE')
   return report
  })
 },
 async parties(ctx:RpcContext,q:PaymentHistoryPartyQuery):Promise<PaymentHistoryParties>{
  if(!isPaymentHistoryPartyQuery(q))throw new RpcFault('INVALID_PAYLOAD')
  return withPaymentHistoryScope(ctx,q,(tx,_actor,scope)=>readPaymentHistoryParties(tx,scope,q))
 }
}
