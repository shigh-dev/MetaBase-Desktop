// Business document numbering. UUID primary keys and old postings are untouched.
import { Prisma } from '../../../../generated/prisma/client'
import { fail,type Tx,type Scope } from './payments.party-settlements.integrity'

export function nextNumber(maximum:string|undefined):string{
 if(!maximum||!/^\d{1,12}$/.test(maximum))return fail()
 const next=BigInt(maximum)+1n
 if(next>999999999999n)return fail()
 return next.toString().padStart(6,'0')
}

// A journal number is entity-wide, so the PS series must be entity-wide too.
// Existing UUID-based PS and PSJ codes do not participate in the numeric series.
// This function is called only in the serializable posting transaction.
export async function nextPartySettlementCodes(tx:Tx,scope:Scope){
 const result=await tx.$queryRaw<{maximum:string}[]>(Prisma.sql`
 SELECT CAST(COALESCE(MAX(value),0) AS TEXT) AS maximum FROM (
  SELECT CAST(substr(paymentCode,4) AS INTEGER) AS value FROM Payment
   WHERE tenantId=${scope.tenantId} AND legalEntityId=${scope.legalEntityId}
   AND paymentCode GLOB 'PS-*' AND length(substr(paymentCode,4)) BETWEEN 1 AND 12 AND substr(paymentCode,4) NOT GLOB '*[^0-9]*'
  UNION ALL
  SELECT CAST(substr(documentNumber,4) AS INTEGER) AS value FROM Payment
   WHERE tenantId=${scope.tenantId} AND legalEntityId=${scope.legalEntityId}
   AND documentNumber GLOB 'PS-*' AND length(substr(documentNumber,4)) BETWEEN 1 AND 12 AND substr(documentNumber,4) NOT GLOB '*[^0-9]*'
  UNION ALL
  SELECT CAST(substr(entryCode,5) AS INTEGER) AS value FROM JournalEntry
   WHERE tenantId=${scope.tenantId} AND legalEntityId=${scope.legalEntityId}
   AND entryCode GLOB 'PSJ-*' AND length(substr(entryCode,5)) BETWEEN 1 AND 12 AND substr(entryCode,5) NOT GLOB '*[^0-9]*'
  UNION ALL
  SELECT CAST(substr(documentNumber,4) AS INTEGER) AS value FROM JournalEntry
   WHERE tenantId=${scope.tenantId} AND legalEntityId=${scope.legalEntityId}
   AND documentNumber GLOB 'PS-*' AND length(substr(documentNumber,4)) BETWEEN 1 AND 12 AND substr(documentNumber,4) NOT GLOB '*[^0-9]*'
 )`)
 const number=nextNumber(result[0]?.maximum)
 return {paymentCode:`PS-${number}`,journalCode:`PSJ-${number}`}
}

// Backward-compatible explicit references still use the previous duplicate
// protection. New clients send no reference; use the reserved business code.
// If a legacy manually-entered reference already uses that code, avoid collision.
export async function resolvePaymentReference(tx:Tx,scope:Scope,accountId:string,paymentCode:string,manual?:string):Promise<string>{
 const used=async(referenceNumber:string)=>Boolean(await tx.payment.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,branchId:scope.branchId,partyAccountId:accountId,referenceNumber,status:'POSTED'},select:{id:true}}))
 if(manual!==undefined){
  if(await used(manual))return fail()
  return manual
 }
 for(let i=0;i<100;i++){
  const candidate=i===0?paymentCode:`${paymentCode}-${String(i).padStart(2,'0')}`
  if(!await used(candidate))return candidate
 }
 return fail()
}
