import { randomUUID } from 'node:crypto'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { LedgerAccount,PaymentMethod,AccountingPeriod } from '../../../../generated/prisma/client'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { preparePartyOpeningAccount,preparePartyOpeningPeriod } from '../accounting/accounting.party-opening.setup'
import { partyOpeningFx } from '../../../shared/contracts/party-opening'
import { PARTY_SETTLEMENT_SOURCE,settlementDirection,settlementNormalDelta,settlementCashBase,type PartySettlementPost,type PartySettlementOptionsRequest,type PartySettlementReceipt } from '../../../shared/contracts/payments/party-settlements'
import { appendPaymentWorkflowAudit,paymentWorkflowDigest } from './payments.workflow.audit'
import { nextPartySettlementCodes,resolvePaymentReference } from './payments.numbering'
import { readAllocationTarget,type AllocationTarget } from './payments.party-allocation.service'
import { fail,MAX,partyProofInclude,partyPaymentHash,verifyPartySettlement,settlementSnapshot,settlementAudit,readSettlementAccount,requireSettlementAccount,validCash,validCashMethod,readCashPosition,type Tx,type Scope,type SettlementSnapshot,type PartyPaymentProof } from './payments.party-settlements.integrity'
type Actor=AuthorizedFeatureActor
type Account=Awaited<ReturnType<typeof readSettlementAccount>>['account']
const actorFields=(a:Actor)=>({createdById:a.userId,updatedById:a.userId,originDeviceId:a.deviceId})
const entityOf=(s:Scope)=>({tenantId:s.tenantId,legalEntityId:s.legalEntityId})
const digest=paymentWorkflowDigest
export async function readCashConfiguration(tx:Tx,scope:Scope,currency:string,base:string,direction:'RECEIPT'|'DISBURSEMENT',now:Date){
 const entity=entityOf(scope),matching=await tx.ledgerAccount.findMany({where:{...entity,isCashAccount:true,archivedAt:null,OR:[{currencyPolicy:'SPECIFIC_CURRENCY',currencyCode:currency},{currencyPolicy:'MULTI_CURRENCY'},...(currency===base?[{currencyPolicy:'BASE_ONLY' as const}]:[])]},take:3})
 if(matching.length>1||matching[0]&&!validCash(matching[0],currency,base))return fail()
 const candidates=await tx.paymentMethod.findMany({where:{tenantId:scope.tenantId,type:'CASH',status:'ACTIVE',archivedAt:null,...(direction==='RECEIPT'?{allowReceipts:true}:{allowDisbursements:true})},take:101})
 if(candidates.length>100)return fail()
 const usable=candidates.filter(m=>validCashMethod(m,direction))
 // Do not silently choose between multiple cash methods. Existing method rules stay untouched.
 const method=usable.length===1?usable[0]:usable.find(m=>m.code==='PTY-CASH')??null
 if((usable.length>1&&!method)||(candidates.length>0&&usable.length===0))return fail()
 const cash=matching[0]??null
 const position=cash?await readCashPosition(tx,scope,cash,currency,base,now):{native:0n,book:0n}
 return {cash,method,position}
}
async function setupAudit(tx:Tx,actor:Actor,scope:Scope,type:'LEDGER_ACCOUNT'|'PAYMENT_METHOD',id:string){
 await appendPaymentWorkflowAudit(tx,actor,{...scope,resourceType:type,resourceId:id,actionCode:'PARTY_SETTLEMENT_SETUP',beforeVersion:null,afterVersion:1,beforeStatus:null,afterStatus:'ACTIVE',fields:['status','code']})
}
async function prepareCash(tx:Tx,actor:Actor,scope:Scope,currency:string,base:string,direction:'RECEIPT'|'DISBURSEMENT',now:Date,c:Awaited<ReturnType<typeof readCashConfiguration>>){
 let {cash,method}=c
 if(!cash){
  const specific=currency!==base,code=specific?`PTY-CASH-${currency}`:'PTY-CASH',name=specific?`Cash ${currency}`:'Cash'
  if(await tx.ledgerAccount.count({where:{...entityOf(scope),code}}))return fail()
  cash=await tx.ledgerAccount.create({data:{...entityOf(scope),...actorFields(actor),code,name,normalizedName:name.toLowerCase(),type:'ASSET',normalBalance:'DEBIT',currencyPolicy:specific?'SPECIFIC_CURRENCY':'BASE_ONLY',currencyCode:specific?currency:null,status:'ACTIVE',activatedAt:now,isPostable:true,allowManualPosting:false,allowAutomaticPosting:true,requiresPartyAccount:false,allowNegativeBalance:false,isCashAccount:true,sourceKey:'METABASE:PARTY_SETTLEMENT_V1'}})
  await setupAudit(tx,actor,scope,'LEDGER_ACCOUNT',cash.id)
 }
 if(!method){
  const code='PTY-CASH'
  if(await tx.paymentMethod.count({where:{tenantId:scope.tenantId,code}}))return fail()
  method=await tx.paymentMethod.create({data:{tenantId:scope.tenantId,...actorFields(actor),code,name:'Cash',normalizedName:'cash',type:'CASH',status:'ACTIVE',activatedAt:now,allowReceipts:true,allowDisbursements:true,allowRefunds:false,allowOfflineCapture:false,allowPartialPayment:true,isCashEquivalent:true,isElectronic:false}})
  await setupAudit(tx,actor,scope,'PAYMENT_METHOD',method.id)
 }
 if(!validCash(cash,currency,base)||!validCashMethod(method,direction))return fail()
 return {cash,method}
}
export async function prepareFx(tx:Tx,actor:Actor,scope:Scope,credit:boolean,now:Date){
 const entity=entityOf(scope),code=credit?'PTY-FX-GAIN':'PTY-FX-LOSS',name=credit?'Realized exchange gain':'Realized exchange loss'
 let ledger=await tx.ledgerAccount.findFirst({where:{...entity,code}})
 if(!ledger){
  ledger=await tx.ledgerAccount.create({data:{...entity,...actorFields(actor),code,name,normalizedName:name.toLowerCase(),type:credit?'OTHER_INCOME':'OTHER_EXPENSE',normalBalance:credit?'CREDIT':'DEBIT',currencyPolicy:'BASE_ONLY',status:'ACTIVE',activatedAt:now,isPostable:true,allowManualPosting:false,allowAutomaticPosting:true,sourceKey:'METABASE:PARTY_SETTLEMENT_V1'}})
  await setupAudit(tx,actor,scope,'LEDGER_ACCOUNT',ledger.id)
 }
 if(ledger.sourceKey!=='METABASE:PARTY_SETTLEMENT_V1'||ledger.status!=='ACTIVE'||ledger.archivedAt||ledger.type!==(credit?'OTHER_INCOME':'OTHER_EXPENSE')||ledger.normalBalance!==(credit?'CREDIT':'DEBIT')||ledger.currencyPolicy!=='BASE_ONLY'||!ledger.isPostable||!ledger.allowAutomaticPosting||ledger.allowManualPosting||ledger.requiresPartyAccount||ledger.isCashAccount||ledger.isBankAccount||ledger.isTaxAccount||ledger.version>=2147483647)return fail()
 return ledger
}
export async function prepareSettlementOptions(tx:Tx,actor:Actor,scope:Scope,q:PartySettlementOptionsRequest,now:Date){
 const {account,view}=await readSettlementAccount(tx,scope,q.accountId)
 requireSettlementAccount(account)
 if(q.targetKind==='INVOICE')return fail()
 const target=q.targetKind==='RETURN'&&q.targetId?await (await import('./payments.return-refund.service')).readReturnRefundTarget(tx,actor,scope,account,q.targetId):q.targetKind&&q.targetKind!=='RETURN'&&q.targetId?await readAllocationTarget(tx,scope,account,q.targetKind,q.targetId,true):null
 const config=await readOpeningCurrencies(tx,scope),currency=config.currencies.find(c=>c.code===account.currencyCode),base=config.currencies.find(c=>c.code===config.baseCurrencyCode)
 if(!currency||!base)return fail()
 const direction=settlementDirection(account.accountType,q.operation),cash=await readCashConfiguration(tx,scope,currency.code,base.code,direction,now)
 const blocker=q.operation==='SETTLE'&&(!target||target.outstanding<=0n||BigInt(view.balanceMinor)<=0n)?'NO_OUTSTANDING':q.operation==='REFUND'&&(!target||target.outstanding<=0n||BigInt(view.balanceMinor)>=0n)?'NO_OUTSTANDING':!currency.rate?'FX_RATE_REQUIRED':direction==='DISBURSEMENT'&&cash.position.native===0n?'INSUFFICIENT_CASH':null
 const fingerprint=digest(['party-settlement-options-v1',scope,q.accountId,q.operation,q.targetKind,q.targetId,account.id,account.version,view.balanceMinor,target?.outstanding.toString()??null,target?.baseOutstanding.toString()??null,currency.rate,currency.rateId,cash.cash?.id??null,cash.cash?.version??null,cash.position.native.toString(),cash.position.book.toString(),cash.method?.id??null,cash.method?.version??null])
 return {account,view,target,config,currency,base,direction,cash,fingerprint,blocker}
}
export function receiptFromProof(p:PartyPaymentProof,s:SettlementSnapshot,alreadyReversed=false):PartySettlementReceipt{
 return {id:p.id,code:p.paymentCode,date:p.paymentDate.toISOString(),partyId:p.partyId!,partyAccountId:p.partyAccountId!,name:p.partyNameSnapshot??'',partyCode:p.partyCodeSnapshot??'',accountType:s.accountType,currencyCode:p.currencyCode,minorUnits:s.minorUnits,direction:p.direction,purpose:s.purpose,amountMinor:p.amountMinor.toString(),description:p.description,reference:s.reference,targetKind:s.targetKind,targetId:s.targetId,targetCode:s.targetCode,beforeMinor:s.before,afterMinor:s.after,journalId:p.journalEntries[0].id,reversesPaymentId:p.reversesPaymentId,reversed:alreadyReversed,canReverse:s.purpose!=='REVERSAL'&&!alreadyReversed,storeName:s.storeName,operator:s.operator,status:'POSTED',version:p.version}
}
type LineSpec={ledger:LedgerAccount;key:'PARTY'|'CASH'|'FX';partyAccountId:string|null;currency:string;debit:bigint;credit:bigint;baseDebit:bigint;baseCredit:bigint;rateId:string|null}
interface WriteInput {account:Account;scope:Scope;actor:Actor;method:PaymentMethod;period:AccountingPeriod;lines:LineSpec[];snapshot:SettlementSnapshot;target:AllocationTarget|null;amount:bigint;direction:'RECEIPT'|'DISBURSEMENT';description:string;operationId:string;reversesPaymentId:string|null;now:Date}
export async function writeSettlement(tx:Tx,x:WriteInput){
 const {scope,actor,account,method,period,lines,snapshot,target,amount,direction,description,operationId,reversesPaymentId,now}=x,entity=entityOf(scope),fields=actorFields(actor)
 const id=randomUUID(),journalId=randomUUID(),codes=await nextPartySettlementCodes(tx,scope),code=codes.paymentCode
 const s={...snapshot,reference:await resolvePaymentReference(tx,scope,account.id,code,snapshot.reference||undefined)}
 const proofRef=`PARTY_SETTLEMENT:${s.requestHash}`
 const totalDebit=lines.reduce((n,l)=>n+l.baseDebit,0n),totalCredit=lines.reduce((n,l)=>n+l.baseCredit,0n)
 if(totalDebit!==totalCredit||totalDebit<=0n||totalDebit>MAX)return fail()
 const p=await tx.payment.create({data:{...scope,...fields,id,paymentCode:code,documentNumber:code,partyId:account.partyId,partyAccountId:account.id,paymentMethodId:method.id,paymentMethodCodeSnapshot:method.code,paymentMethodNameSnapshot:method.name,partyAccountCodeSnapshot:account.accountCode,partyCodeSnapshot:account.party.code,partyNameSnapshot:account.party.displayName,currencyCode:account.currencyCode,direction,status:'POSTED',source:'SYSTEM',sourceDocumentType:PARTY_SETTLEMENT_SOURCE,sourceDocumentId:s.targetId??account.id,settlementStatus:'NOT_REQUIRED',amountMinor:amount,allocatedAmountMinor:target?amount:0n,unallocatedAmountMinor:target?0n:amount,isAdvancePayment:s.purpose==='ADVANCE',isSystemGenerated:true,referenceNumber:s.reference,description,internalNotes:JSON.stringify(s),reversesPaymentId,reversalReasonCode:reversesPaymentId?'PARTY_SETTLEMENT_CORRECTION':null,idempotencyKey:operationId,paymentDate:now,effectiveAt:now,lastAllocatedAt:target?now:null,requiresApproval:true,approvedAt:now,approvedById:actor.userId,approvalReference:proofRef,postedAt:now,postedById:actor.userId}})
 if(target){
  const reverse=s.purpose==='REVERSAL'
  await tx.paymentAllocation.create({data:{...scope,...fields,paymentId:id,partyAccountId:account.id,currencyCode:account.currencyCode,allocationKey:'PARTY_SETTLEMENT',allocationNumber:1,kind:reverse?'REVERSE':'APPLY',status:'POSTED',targetType:s.targetKind==='OPENING'?'PARTY_OPENING':'PARTY_PAYMENT',partyOpeningId:s.targetKind==='OPENING'?s.targetId:null,partyPaymentId:s.targetKind==='CREDIT'?s.targetId:null,amountMinor:amount,targetDocumentNumberSnapshot:target.view.code,targetDocumentDateSnapshot:target.date,targetCurrencyCodeSnapshot:account.currencyCode,targetTotalMinorSnapshot:target.total,targetOutstandingBeforeMinor:target.outstanding,targetOutstandingAfterMinor:target.outstanding+(reverse?amount:-amount),paymentAmountMinorSnapshot:amount,paymentUnallocatedBeforeMinor:amount,paymentUnallocatedAfterMinor:0n,description,reasonCode:reverse?'PARTY_SETTLEMENT_CORRECTION':null,sourceDocumentType:PARTY_SETTLEMENT_SOURCE,sourceDocumentId:s.targetId,allocatedById:actor.userId,postedById:actor.userId,allocatedAt:now,postedAt:now,effectiveAt:now}})
 }
 await tx.journalEntry.create({data:{...scope,...fields,id:journalId,accountingPeriodId:period.id,baseCurrencyCode:s.baseCurrencyCode,entryCode:codes.journalCode,documentNumber:code,type:'AUTOMATIC',status:'POSTED',sourceType:'PAYMENT',paymentId:id,sourceDocumentId:id,sourceDocumentNumber:code,sourceAggregateVersion:1,description:description,accountingDate:now,documentDate:now,effectiveAt:now,baseDebitMinor:totalDebit,baseCreditMinor:totalCredit,lineCount:lines.length,postedLineCount:lines.length,isSystemGenerated:true,requiresApproval:true,approvedAt:now,approvedById:actor.userId,approvalReference:proofRef,calculationHash:s.requestHash,idempotencyKey:`party-settlement:${id}`,postedAt:now,postedById:actor.userId}})
 for(const [i,l] of lines.entries()){
  const foreign=l.currency!==s.baseCurrencyCode
  const native=l.debit+l.credit,book=l.baseDebit+l.baseCredit
  if(native<=0n||book<=0n||native>MAX||book>MAX)return fail()
  await tx.journalLine.create({data:{...entity,journalEntryId:journalId,ledgerAccountId:l.ledger.id,partyAccountId:l.partyAccountId,currencyCode:l.currency,lineKey:l.key,lineNumber:i+1,source:'SYSTEM',debitMinor:l.debit,creditMinor:l.credit,baseDebitMinor:l.baseDebit,baseCreditMinor:l.baseCredit,...(foreign?{fxRateNumerator:book,fxRateDenominator:native,fxRateSource:'PARTY_SETTLEMENT_CARRY_V1',fxRateReference:l.rateId,fxRateEffectiveAt:now}:{}),accountCodeSnapshot:l.ledger.code,accountNameSnapshot:l.ledger.name,accountTypeSnapshot:l.ledger.type,normalBalanceSnapshot:l.ledger.normalBalance,partyAccountCodeSnapshot:l.partyAccountId?account.accountCode:null,partyCodeSnapshot:l.partyAccountId?account.party.code:null,partyNameSnapshot:l.partyAccountId?account.party.displayName:null,sourceDocumentType:'PAYMENT',sourceDocumentId:id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})
 }
 if((await tx.accountingPeriod.updateMany({where:{...entity,id:period.id,status:'OPEN',version:period.version,expectedEntryCount:{lt:MAX},allowAutomaticPosting:true},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalEntryId:journalId,lastJournalPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 if((await tx.partyAccount.updateMany({where:{...entity,id:account.id,version:account.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 for(const l of lines){
  if((await tx.ledgerAccount.updateMany({where:{...entity,id:l.ledger.id,version:l.ledger.version,status:'ACTIVE',allowAutomaticPosting:true},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 }
 const data=await tx.payment.findFirst({where:{...scope,id:p.id},include:partyProofInclude})
 if(!data)return fail()
 const hash=partyPaymentHash(data)
 if((await tx.journalEntry.updateMany({where:{...entity,id:journalId,postingHash:null},data:{postingHash:hash}})).count!==1)return fail()
 await settlementAudit(tx,actor,scope,data,hash)
 const saved=await tx.payment.findFirst({where:{...scope,id},include:partyProofInclude})
 if(!saved)return fail()
 await verifyPartySettlement(tx,saved,account)
 const after=await readSettlementAccount(tx,scope,account.id)
 if(after.view.balanceMinor!==s.after)return fail()
 return saved
}
export async function postPartySettlement(tx:Tx,actor:Actor,scope:Scope,q:PartySettlementPost){
 const requestHash=digest(['party-settlement-post-v1',actor.tenantId,actor.userId,actor.deviceId,q])
 const replay=await tx.payment.findFirst({where:{tenantId:scope.tenantId,branchId:scope.branchId,idempotencyKey:q.idempotencyKey},include:partyProofInclude})
 if(replay){
  if(replay.legalEntityId!==scope.legalEntityId||replay.partyAccountId!==q.accountId||replay.createdById!==actor.userId||replay.originDeviceId!==actor.deviceId)return fail()
  const s=await verifyPartySettlement(tx,replay)
  if(s.requestHash!==requestHash)return fail()
  const reversed=await tx.payment.count({where:{tenantId:scope.tenantId,reversesPaymentId:replay.id,status:'POSTED'}})
  return receiptFromProof(replay,s,!!reversed)
 }
 const now=new Date(),c=await prepareSettlementOptions(tx,actor,scope,q,now),amount=BigInt(q.amountMinor)
 if(c.blocker||c.fingerprint!==q.fingerprint||c.view.balanceMinor!==q.expectedBalanceMinor||q.expectedOutstandingMinor!==(c.target?.outstanding.toString()??null)||!c.currency.rate)return fail()
 const before=BigInt(c.view.balanceMinor),after=before+settlementNormalDelta(q.operation,amount)
 if(after>MAX||after< -MAX||q.operation==='SETTLE'&&(amount>before||!c.target||amount>c.target.outstanding||c.target.allocationCount>=10000||(!c.account.allowPartialSettlement&&amount!==c.target.outstanding)))return fail()
 if(q.operation==='REFUND'&&(!c.target||amount>c.target.outstanding||after>0n||c.target.allocationCount>=10000||(!c.account.allowPartialSettlement&&amount!==c.target.outstanding)))return fail()
 if(c.direction==='DISBURSEMENT'&&amount>c.cash.position.native)return fail()
 const valuation=partyOpeningFx(q.amountMinor,c.currency.rate,c.currency.minorUnits,c.base.minorUnits)
 if(!valuation)return fail()
 const {cash,method}=await prepareCash(tx,actor,scope,c.currency.code,c.base.code,c.direction,now,c.cash)
 if(c.target&&!method.allowPartialPayment&&amount!==c.target.outstanding)return fail()
 let account=c.account
 let control:LedgerAccount
 if(account.ledgerAccountId){
  const existing=await tx.ledgerAccount.findFirst({where:{...entityOf(scope),id:account.ledgerAccountId}})
  if(!existing)return fail()
  control=existing
 }else{
  if(q.operation==='SETTLE')return fail()
  const prepared=await preparePartyOpeningAccount(tx,actor,scope,account.partyId,account.accountType,account.currencyCode,c.base.code,now)
  account={...account,...prepared.account};control=prepared.control
 }
 if(control.status!=='ACTIVE'||control.archivedAt||!control.isPostable||!control.allowAutomaticPosting||!control.requiresPartyAccount||control.isCashAccount||control.isBankAccount||control.isTaxAccount||control.version>=2147483647||control.normalBalance!==(account.accountType==='RECEIVABLE'?'DEBIT':'CREDIT')||control.type!==(account.accountType==='RECEIVABLE'?'ASSET':'LIABILITY')||!(account.currencyCode===c.base.code?control.currencyPolicy==='BASE_ONLY'||control.currencyPolicy==='MULTI_CURRENCY'||control.currencyPolicy==='SPECIFIC_CURRENCY'&&control.currencyCode===account.currencyCode:control.currencyPolicy==='MULTI_CURRENCY'||control.currencyPolicy==='SPECIFIC_CURRENCY'&&control.currencyCode===account.currencyCode))return fail()
 const period=await preparePartyOpeningPeriod(tx,actor,scope,c.base.code,now)
 const partyBase=c.target?(amount*c.target.baseOutstanding+c.target.outstanding/2n)/c.target.outstanding:valuation.baseAmountMinor
 const cashBase=c.direction==='RECEIPT'?valuation.baseAmountMinor:settlementCashBase(amount,c.cash.position.native,c.cash.position.book)
 if(partyBase<=0n||cashBase<=0n||c.target&&amount<c.target.outstanding&&partyBase>=c.target.baseOutstanding)return fail()
 const receipt=c.direction==='RECEIPT',nextCash=c.cash.position.native+(receipt?amount:-amount),nextCashBase=c.cash.position.book+(receipt?cashBase:-cashBase)
 if(nextCash<0n||nextCashBase<0n||(nextCash===0n)!==(nextCashBase===0n)||nextCash>MAX||nextCashBase>MAX)return fail()
 const lines:LineSpec[]=[
  {ledger:control,key:'PARTY',partyAccountId:account.id,currency:account.currencyCode,debit:receipt?0n:amount,credit:receipt?amount:0n,baseDebit:receipt?0n:partyBase,baseCredit:receipt?partyBase:0n,rateId:c.currency.rateId},
  {ledger:cash,key:'CASH',partyAccountId:null,currency:account.currencyCode,debit:receipt?amount:0n,credit:receipt?0n:amount,baseDebit:receipt?cashBase:0n,baseCredit:receipt?0n:cashBase,rateId:c.currency.rateId}
 ]
 const diff=receipt?cashBase-partyBase:partyBase-cashBase
 if(diff!==0n){const ledger=await prepareFx(tx,actor,scope,diff>0n,now);lines.push({ledger,key:'FX',partyAccountId:null,currency:c.base.code,debit:diff<0n?-diff:0n,credit:diff>0n?diff:0n,baseDebit:diff<0n?-diff:0n,baseCredit:diff>0n?diff:0n,rateId:null})}
 const [store,operator]=await Promise.all([tx.legalEntity.findFirst({where:{tenantId:scope.tenantId,id:scope.legalEntityId},select:{name:true}}),tx.user.findUnique({where:{id:actor.userId},select:{username:true}})])
 const snapshot:SettlementSnapshot={format:'party-settlement-v1',requestHash,accountType:account.accountType,purpose:q.operation,targetKind:q.targetKind as 'OPENING'|'CREDIT'|'RETURN'|null,targetId:q.targetId,targetCode:c.target?.view.code??null,before:before.toString(),after:after.toString(),partyBaseMinor:partyBase.toString(),cashBaseMinor:cashBase.toString(),minorUnits:c.currency.minorUnits,baseCurrencyCode:c.base.code,storeName:store?.name??'',operator:operator?.username??actor.userId,reference:q.reference??'',rateId:c.currency.rateId}
 const saved=await writeSettlement(tx,{account,scope,actor,method,period,lines,snapshot,target:q.operation==='REFUND'?null:c.target,amount,direction:c.direction,description:q.description,operationId:q.idempotencyKey,reversesPaymentId:null,now})
 if(q.operation==='REFUND'&&c.target){const target=await (await import('./payments.return-refund.service')).readReturnRefundTarget(tx,actor,scope,account,c.target.view.id);if(target.outstanding!==c.target.outstanding-amount||target.baseOutstanding!==c.target.baseOutstanding-partyBase)return fail()}
 else if(c.target){const target=await readAllocationTarget(tx,scope,account,c.target.view.kind as 'OPENING'|'CREDIT',c.target.view.id);if(target.outstanding!==c.target.outstanding-amount||target.baseOutstanding!==c.target.baseOutstanding-partyBase)return fail()}
 return receiptFromProof(saved,settlementSnapshot(saved))
}
