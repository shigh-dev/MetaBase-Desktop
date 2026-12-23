import { RpcFault } from '../../platform/ipc/rpc-router'
import { verifyPartyOpening } from '../parties/parties.opening.integrity'
import { PARTY_SETTLEMENT_SOURCE,type PartySettlementTarget } from '../../../shared/contracts/payments/party-settlements'
import { partyProofInclude,verifyPartySettlement,fail,MAX,type Tx,type Scope,type PartyPaymentProof } from './payments.party-settlements.integrity'
import type { PartyAccount } from '../../../../generated/prisma/client'
type Account=Pick<PartyAccount,'id'|'partyId'|'accountType'|'currencyCode'|'ledgerAccountId'>
export interface AllocationTarget {view:PartySettlementTarget;total:bigint;baseTotal:bigint;outstanding:bigint;baseOutstanding:bigint;date:Date;allocationCount:number}
export async function verifiedCorrection(tx:Tx,scope:Scope,p:PartyPaymentProof,account:Account){
 if(!p.reversesPaymentId)return fail()
 const original=await tx.payment.findFirst({where:{...scope,id:p.reversesPaymentId},include:partyProofInclude})
 if(!original||original.reversesPaymentId||original.amountMinor!==p.amountMinor||original.direction===p.direction||original.partyId!==p.partyId||original.partyAccountId!==p.partyAccountId||original.currencyCode!==p.currencyCode)return fail()
 const s=await verifyPartySettlement(tx,p,account),o=await verifyPartySettlement(tx,original,account)
 if(s.purpose!=='REVERSAL'||o.purpose==='REVERSAL'||s.targetKind!==o.targetKind||s.targetId!==o.targetId||s.partyBaseMinor!==o.partyBaseMinor||s.cashBaseMinor!==o.cashBaseMinor)return fail()
 const source=original.journalEntries[0].lines
 for(const line of p.journalEntries[0].lines){
  const old=source.find(l=>l.lineKey===line.lineKey)
  if(!old||old.ledgerAccountId!==line.ledgerAccountId||old.partyAccountId!==line.partyAccountId||old.currencyCode!==line.currencyCode||old.debitMinor!==line.creditMinor||old.creditMinor!==line.debitMinor||old.baseDebitMinor!==line.baseCreditMinor||old.baseCreditMinor!==line.baseDebitMinor)return fail()
 }
 if(source.length!==p.journalEntries[0].lines.length||await tx.payment.count({where:{tenantId:scope.tenantId,reversesPaymentId:original.id,status:{notIn:['FAILED','CANCELLED','VOIDED']}}})!==1)return fail()
 return original
}
export async function readAllocationTarget(tx:Tx,scope:Scope,account:Account,kind:'OPENING'|'CREDIT',id:string,allowClosed=false):Promise<AllocationTarget>{
 let code:string,date:Date,description:string|null,total:bigint,baseTotal:bigint,closed=false
 if(kind==='OPENING'){
  const row=await tx.partyOpening.findFirst({where:{...scope,id,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode,accountType:account.accountType,reversesOpeningId:null},include:{reversedBy:{select:{id:true}}}})
  if(!row)throw new RpcFault('INVALID_REQUEST')
  await verifyPartyOpening(tx,row)
  if(row.reversedBy)closed=true
  code=row.documentCode;date=row.paperDate;description=row.description;total=row.amountMinor;baseTotal=row.baseAmountMinor
 }else{
  const row=await tx.payment.findFirst({where:{...scope,id,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,partyAccountId:account.id,partyId:account.partyId,currencyCode:account.currencyCode,status:'POSTED',reversesPaymentId:null},include:partyProofInclude})
  if(!row)throw new RpcFault('INVALID_REQUEST')
  const s=await verifyPartySettlement(tx,row,account)
  if(s.purpose!=='LOAN'&&s.purpose!=='ADVANCE')return fail()
  const reverse=await tx.payment.findMany({where:{tenantId:scope.tenantId,reversesPaymentId:row.id,status:{notIn:['FAILED','CANCELLED','VOIDED']}},include:partyProofInclude,take:2})
  if(reverse.length>1)return fail()
  if(reverse[0]){await verifiedCorrection(tx,scope,reverse[0],account);closed=true}
  code=row.paymentCode;date=row.paymentDate;description=row.description;total=row.amountMinor;baseTotal=BigInt(s.partyBaseMinor)
 }
 if(total<=0n||baseTotal<=0n||total>MAX||baseTotal>MAX)return fail()
 // Read all allocations against the globally unique target, then verify scope and exact original evidence.
 const rows=await tx.paymentAllocation.findMany({where:{...(kind==='OPENING'?{partyOpeningId:id}:{partyPaymentId:id}),status:{not:'CANCELLED'}},include:{payment:{include:partyProofInclude}},take:10001})
 if(rows.length>10000)return fail()
 let net=0n,baseNet=0n
 if(kind==='OPENING'){const {readPaperReturnCredits}=await import('../trade-returns/trade-returns.integrity');net=await readPaperReturnCredits(tx,scope,id);baseNet=net}
 for(const a of rows){
  if(a.tenantId!==scope.tenantId||a.legalEntityId!==scope.legalEntityId||a.branchId!==scope.branchId||a.partyAccountId!==account.id||a.currencyCode!==account.currencyCode||a.status!=='POSTED'||a.targetType!==(kind==='OPENING'?'PARTY_OPENING':'PARTY_PAYMENT')||a.targetTotalMinorSnapshot!==total||a.targetDocumentNumberSnapshot!==code||a.payment.allocations[0]?.id!==a.id)return fail()
  const s=await verifyPartySettlement(tx,a.payment,account)
  if(s.targetId!==id||s.targetKind!==kind)return fail()
  if(a.kind==='REVERSE')await verifiedCorrection(tx,scope,a.payment,account)
  else if(s.purpose!=='SETTLE')return fail()
  const sign=a.kind==='REVERSE'?-1n:1n
  net+=sign*a.amountMinor;baseNet+=sign*BigInt(s.partyBaseMinor)
 }
 if(net<0n||net>total||baseNet<0n||baseNet>baseTotal||(net===total)!==(baseNet===baseTotal)||(closed&&(net!==0n||baseNet!==0n)))return fail()
 const outstanding=closed?0n:total-net,baseOutstanding=closed?0n:baseTotal-baseNet
 if(closed&&!allowClosed)return fail()
 return {view:{id,kind,code,date:date.toISOString(),description,amountMinor:total.toString(),outstandingMinor:outstanding.toString(),verified:!closed},total,baseTotal,outstanding,baseOutstanding,date,allocationCount:rows.length}
}
