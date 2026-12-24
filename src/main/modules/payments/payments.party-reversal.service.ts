import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { PartySettlementReverse } from '../../../shared/contracts/payments/party-settlements'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { preparePartyOpeningPeriod } from '../accounting/accounting.party-opening.setup'
import { paymentWorkflowDigest } from './payments.workflow.audit'
import { partyProofInclude,verifyPartySettlement,settlementSnapshot,readSettlementAccount,requireSettlementAccount,readCashPosition,validCashMethod,fail,MAX,type Tx,type Scope,type SettlementSnapshot } from './payments.party-settlements.integrity'
import { readAllocationTarget,verifiedCorrection } from './payments.party-allocation.service'
import { writeSettlement,receiptFromProof } from './payments.party-settlements.posting'
export async function reversePartySettlement(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PartySettlementReverse){
 const requestHash=paymentWorkflowDigest(['party-settlement-reverse-v1',actor.tenantId,actor.userId,actor.deviceId,q])
 const replay=await tx.payment.findFirst({where:{tenantId:scope.tenantId,branchId:scope.branchId,idempotencyKey:q.idempotencyKey},include:partyProofInclude})
 if(replay){
  if(replay.legalEntityId!==scope.legalEntityId||replay.reversesPaymentId!==q.paymentId||replay.createdById!==actor.userId||replay.originDeviceId!==actor.deviceId)return fail()
  const s=await verifyPartySettlement(tx,replay)
  if(s.requestHash!==requestHash||s.purpose!=='REVERSAL'||!replay.partyAccountId)return fail()
  const {account}=await readSettlementAccount(tx,scope,replay.partyAccountId)
  await verifiedCorrection(tx,scope,replay,account)
  return receiptFromProof(replay,s)
 }
 const original=await tx.payment.findFirst({where:{...scope,id:q.paymentId,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,status:'POSTED',reversesPaymentId:null},include:partyProofInclude})
 if(!original||!original.partyAccountId)return fail()
 const {account,view}=await readSettlementAccount(tx,scope,original.partyAccountId)
 requireSettlementAccount(account)
 const old=await verifyPartySettlement(tx,original,account)
 if(old.purpose==='REVERSAL'||q.expectedBalanceMinor!==view.balanceMinor||await tx.payment.count({where:{tenantId:scope.tenantId,reversesPaymentId:original.id,status:{notIn:['FAILED','CANCELLED','VOIDED']}}})||await tx.refund.count({where:{tenantId:scope.tenantId,originalPaymentId:original.id,status:{notIn:['FAILED','CANCELLED','REJECTED']}}}))return fail()
 const target=old.targetKind&&old.targetKind!=='RETURN'&&old.targetId?await readAllocationTarget(tx,scope,account,old.targetKind,old.targetId):null
 if(target&&(target.outstanding+original.amountMinor>target.total||target.baseOutstanding+BigInt(old.partyBaseMinor)>target.baseTotal))return fail()
 if(old.purpose==='LOAN'||old.purpose==='ADVANCE'){
  const loan=await readAllocationTarget(tx,scope,account,'CREDIT',original.id)
  if(loan.outstanding!==loan.total||loan.baseOutstanding!==loan.baseTotal)return fail()
 }
 const before=BigInt(view.balanceMinor),after=before-(BigInt(old.after)-BigInt(old.before))
 if((old.purpose!=='REFUND'&&after<0n)||after< -MAX||after>MAX)return fail()
 const direction=original.direction==='RECEIPT'?'DISBURSEMENT':'RECEIPT'
 const method=await tx.paymentMethod.findFirst({where:{tenantId:scope.tenantId,id:original.paymentMethodId}})
 // Opposite direction must use an authorized active cash method; legacy one-way methods may require another approved method.
 let chosen=method&&validCashMethod(method,direction)?method:null
 if(!chosen){
  const candidates=await tx.paymentMethod.findMany({where:{tenantId:scope.tenantId,type:'CASH',status:'ACTIVE',archivedAt:null,...(direction==='RECEIPT'?{allowReceipts:true}:{allowDisbursements:true})},take:101})
  const valid=candidates.filter(m=>validCashMethod(m,direction))
  chosen=valid.length===1?valid[0]:valid.find(m=>m.code==='PTY-CASH')??null
 }
 if(!chosen)return fail()
 const now=new Date();if(!original.postedAt||now<=original.postedAt)return fail()
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const period=await preparePartyOpeningPeriod(tx,actor,scope,old.baseCurrencyCode,now)
 const lines: Parameters<typeof writeSettlement>[1]['lines'] = []
 for(const l of original.journalEntries[0].lines){
  const ledger=await tx.ledgerAccount.findFirst({where:{...entity,id:l.ledgerAccountId}})
  if(!ledger||ledger.status!=='ACTIVE'||ledger.archivedAt||!ledger.isPostable||!ledger.allowAutomaticPosting||ledger.version>=2147483647||ledger.code!==l.accountCodeSnapshot||ledger.type!==l.accountTypeSnapshot||ledger.normalBalance!==l.normalBalanceSnapshot||!['PARTY','CASH','FX'].includes(l.lineKey))return fail()
  if(l.lineKey==='PARTY'&&after<0n&&!ledger.allowNegativeBalance)return fail()
  if(l.lineKey==='CASH'){
   const position=await readCashPosition(tx,scope,ledger,original.currencyCode,old.baseCurrencyCode,now)
   const qty=position.native+l.creditMinor-l.debitMinor,base=position.book+l.baseCreditMinor-l.baseDebitMinor
   if(qty<0n||base<0n||qty>MAX||base>MAX||(qty===0n)!==(base===0n))return fail()
  }
  lines.push({ledger,key:l.lineKey as 'PARTY'|'CASH'|'FX',partyAccountId:l.partyAccountId,currency:l.currencyCode,debit:l.creditMinor,credit:l.debitMinor,baseDebit:l.baseCreditMinor,baseCredit:l.baseDebitMinor,rateId:l.fxRateReference})
 }
 const operator=await tx.user.findUnique({where:{id:actor.userId},select:{username:true}})
 const snapshot:SettlementSnapshot={...old,purpose:'REVERSAL',requestHash,before:before.toString(),after:after.toString(),operator:operator?.username??actor.userId,reference:''}
 const saved=await writeSettlement(tx,{account,scope,actor,method:chosen,period,lines,snapshot,target,amount:original.amountMinor,direction,description:q.reason,operationId:q.idempotencyKey,reversesPaymentId:original.id,now})
 await verifiedCorrection(tx,scope,saved,account)
 if(old.purpose==='REFUND'&&old.targetId)await (await import('./payments.return-refund.service')).readReturnRefundTarget(tx,actor,scope,account,old.targetId)
 if(target){const updated=await readAllocationTarget(tx,scope,account,target.view.kind as 'OPENING'|'CREDIT',target.view.id);if(updated.outstanding!==target.outstanding+original.amountMinor||updated.baseOutstanding!==target.baseOutstanding+BigInt(old.partyBaseMinor))return fail()}
 return receiptFromProof(saved,settlementSnapshot(saved))
}
