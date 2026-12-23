import type {PartyAccount} from '../../../../generated/prisma/client'
import {PARTY_SETTLEMENT_SOURCE,returnRefundRemaining} from '../../../shared/contracts/payments/party-settlements'
import {fail,partyProofInclude,verifyPartySettlement,MAX,type Tx,type Scope} from './payments.party-settlements.integrity'
import {verifiedCorrection} from './payments.party-allocation.service'
type Account=Pick<PartyAccount,'id'|'partyId'|'accountType'|'currencyCode'|'ledgerAccountId'>
// Refund documents are immutable cash payments, not edits to original invoice payments.
export async function readInvoiceReturnRefundPosition(tx:Tx,scope:Scope,account:Account,invoiceId:string,total:bigint,paid:bigint,credited:bigint){
 const rows=await tx.payment.findMany({where:{...scope,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,sourceDocumentId:invoiceId,status:{notIn:['CANCELLED','VOIDED','FAILED']}},include:partyProofInclude,orderBy:[{postedAt:'asc'},{id:'asc'}],take:10001})
 if(rows.length>10000)return fail()
 let net=0n,base=0n
 const original=new Map<string,Date>()
 for(const p of rows){
  const s=await verifyPartySettlement(tx,p,account)
  if(s.targetKind!=='RETURN'||s.targetId!==invoiceId)return fail()
  if(s.purpose==='REFUND'){
   if(p.reversesPaymentId||original.has(p.id))return fail()
   if(!p.postedAt)return fail();original.set(p.id,p.postedAt);net+=p.amountMinor;base+=BigInt(s.partyBaseMinor)
  }else if(s.purpose==='REVERSAL'&&p.reversesPaymentId&&original.has(p.reversesPaymentId)){
   if(!p.postedAt||p.postedAt<=original.get(p.reversesPaymentId)!)return fail();original.delete(p.reversesPaymentId);await verifiedCorrection(tx,scope,p,account);net-=p.amountMinor;base-=BigInt(s.partyBaseMinor)
  }else return fail()
  if(net<0n||net>MAX||base<0n||base>MAX)return fail()
 }
 try{returnRefundRemaining(total,paid,credited,net)}catch{return fail()}
 return {native:net,base}
}

export async function readInvoiceReturnRefundTotal(tx:Tx,scope:Scope,account:Account,invoiceId:string,total:bigint,paid:bigint,credited:bigint){
 return (await readInvoiceReturnRefundPosition(tx,scope,account,invoiceId,total,paid,credited)).native
}
