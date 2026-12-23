import { randomUUID } from 'node:crypto'
import type { Prisma, PartyOpening } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { auditPartyOpening } from './parties.financial-account.audit'
import { openingProof,verifyPartyOpening } from './parties.opening.integrity'
export { openingHash,verifyPartyOpening,verifyOpeningJournal } from './parties.opening.integrity'
import { preparePartyOpeningAccount,preparePartyOpeningPeriod,requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import type { PartiesActor } from './parties.permissions'
import { partyOpeningFx, type PartyOpeningBatch, type PartyOpeningLine } from '../../../shared/contracts/party-opening'

type Tx=Prisma.TransactionClient
const MAX=9223372036854775807n
const fail=():never=>{throw new RpcFault('CONFLICT')}
export async function replayPartyOpening(tx:Tx,actor:PartiesActor,batch:PartyOpeningBatch,requestHash:string,partyId?:string){
  const rows=await tx.partyOpening.findMany({where:{tenantId:actor.tenantId,operationId:batch.operationId},orderBy:{rowIndex:'asc'},take:51})
  if(!rows.length)return null
  if(rows.length!==batch.lines.length||rows.some((r,i)=>r.rowIndex!==i||r.legalEntityId!==batch.legalEntityId||r.branchId!==batch.branchId||r.partyId!==rows[0].partyId||(partyId&&r.partyId!==partyId)||r.createdById!==actor.userId||r.originDeviceId!==actor.deviceId||r.requestHash!==requestHash||r.reversesOpeningId))return fail()
  for(const row of rows)await verifyPartyOpening(tx,row)
  return rows
}
export async function postPartyOpeningBatch(tx:Tx,actor:PartiesActor,partyId:string,batch:PartyOpeningBatch,requestHash:string) {
  const scope=await requirePartyOpeningScope(tx,actor,batch)
  const party=await tx.party.findFirst({where:{tenantId:scope.tenantId,id:partyId,status:'ACTIVE',archivedAt:null,mergedIntoPartyId:null},select:{id:true,code:true,displayName:true}})
  if(!party||!await tx.partyRole.findFirst({where:{tenantId:scope.tenantId,partyId,status:'ACTIVE',archivedAt:null},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
  const replay=await replayPartyOpening(tx,actor,batch,requestHash,partyId)
  if(replay)return replay
  const config=await readOpeningCurrencies(tx,scope),base=config.currencies.find(c=>c.code===config.baseCurrencyCode)
  if(!base) return fail()
  const branch=await tx.branch.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,id:scope.branchId},select:{id:true}})
  // Scope was verified against the active device; use a local calendar date from legal settings.
  const settings=await tx.legalEntitySettings.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId},select:{defaultTimeZone:true}})
  if(!branch||!settings)return fail()
  const rows:PartyOpening[]=[]
  for(let i=0;i<batch.lines.length;i++){
    const input=batch.lines[i],source=config.currencies.find(c=>c.code===input.currencyCode)
    if(!source||!source.rate||source.rate!==input.rate) return fail()
    const fx=partyOpeningFx(input.amountMinor,input.rate,source.minorUnits,base.minorUnits)
    const paperDate=new Date(input.paperDate+'T00:00:00.000Z'), now=new Date()
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:settings.defaultTimeZone,year:'numeric',month:'2-digit',day:'2-digit',calendar:'gregory',numberingSystem:'latn'}).formatToParts(now)
    const today=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-')
    if(!fx||input.paperDate>today)throw new RpcFault('INVALID_PAYLOAD')
    // Do not permit a second digital record of the exact same paper item.
    const existing=await tx.partyOpening.findMany({where:{...scope,partyId,accountType:input.accountType,currencyCode:input.currencyCode,amountMinor:fx.amountMinor,paperDate,reversesOpeningId:null,reversedBy:null},select:{paperReference:true},take:501})
    const normalized=input.paperReference.normalize('NFKC').toLowerCase()
    if(existing.length>500||existing.some(row=>row.paperReference.normalize('NFKC').toLowerCase()===normalized))return fail()
    rows.push(await writeOpening(tx,actor,scope,party,input,batch.operationId,i,requestHash,now,{
      currencyMinorUnits:source.minorUnits,baseMinorUnits:base.minorUnits,baseCurrencyCode:base.code,
      amountMinor:fx.amountMinor,baseAmountMinor:fx.baseAmountMinor,fxNumerator:fx.numerator,fxDenominator:fx.denominator,
      rateReference:source.rateId,paperDate,reversesOpeningId:null}))
  }
  return rows
}
type Valuation=Pick<PartyOpening,'currencyMinorUnits'|'baseMinorUnits'|'baseCurrencyCode'|'amountMinor'|'baseAmountMinor'|'fxNumerator'|'fxDenominator'|'rateReference'|'paperDate'|'reversesOpeningId'>
export async function writeOpening(tx:Tx,actor:PartiesActor,scope:{tenantId:string;legalEntityId:string;branchId:string},party:{id:string;code:string;displayName:string},input:Pick<PartyOpeningLine,'accountType'|'currencyCode'|'paperReference'|'description'>,operationId:string,rowIndex:number,requestHash:string,now:Date,value:Valuation){
  const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
  const {account,control,equity}=await preparePartyOpeningAccount(tx,actor,scope,party.id,input.accountType,input.currencyCode,value.baseCurrencyCode,now)
  const period=await preparePartyOpeningPeriod(tx,actor,scope,value.baseCurrencyCode,now)
  const id=randomUUID(),journalId=randomUUID()
  const doc:Omit<PartyOpening,'journalEntryId'>={...scope,...value,id,partyId:party.id,partyAccountId:account.id,accountType:input.accountType,currencyCode:input.currencyCode,paperReference:input.paperReference.normalize('NFKC'),description:input.description.normalize('NFKC'),documentCode:`PO-${id}`,operationId,rowIndex,requestHash,createdById:actor.userId,originDeviceId:actor.deviceId,postedAt:now,version:1}
  const proof=openingProof(doc,control.id,equity.id),debit=(doc.accountType==='RECEIVABLE')!==Boolean(doc.reversesOpeningId),foreign=doc.currencyCode!==doc.baseCurrencyCode
  const current=await tx.journalLine.aggregate({where:{...entity,partyAccountId:account.id,currencyCode:doc.currencyCode,entry:{status:{in:['POSTED','REVERSED']}}},_sum:{debitMinor:true,creditMinor:true}})
  const totalDebit=(current._sum.debitMinor??0n)+(debit?doc.amountMinor:0n)
  const totalCredit=(current._sum.creditMinor??0n)+(debit?0n:doc.amountMinor)
  if(totalDebit<0n||totalCredit<0n||totalDebit>MAX||totalCredit>MAX) return fail()
  const journal=await tx.journalEntry.create({data:{...scope,id:journalId,accountingPeriodId:period.id,baseCurrencyCode:doc.baseCurrencyCode,entryCode:`POJ-${id}`,documentNumber:doc.documentCode,type:'OPENING',status:'POSTED',sourceType:'PARTY_OPENING',sourceDocumentId:id,sourceDocumentNumber:doc.documentCode,sourceAggregateVersion:1,description:doc.reversesOpeningId?'Party opening correction':'Party opening balance',accountingDate:now,documentDate:doc.paperDate,effectiveAt:now,baseDebitMinor:doc.baseAmountMinor,baseCreditMinor:doc.baseAmountMinor,lineCount:2,postedLineCount:2,requiresApproval:true,approvedById:actor.userId,approvedAt:now,approvalReference:`PARTY_OPENING:${proof}`,isSystemGenerated:true,calculationHash:proof,postingHash:proof,idempotencyKey:`party-opening:${id}`,postedAt:now,postedById:actor.userId,createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}})
  const common={...entity,journalEntryId:journal.id,source:'SYSTEM' as const,sourceDocumentType:'PARTY_OPENING',sourceDocumentId:id,isSystemGenerated:true,originDeviceId:actor.deviceId,createdById:actor.userId}
  const assigned=await tx.journalLine.createMany({data:[
    {...common,ledgerAccountId:control.id,partyAccountId:account.id,currencyCode:doc.currencyCode,lineKey:'PARTY_OPENING',lineNumber:1,
      debitMinor:debit?doc.amountMinor:0n,creditMinor:debit?0n:doc.amountMinor,baseDebitMinor:debit?doc.baseAmountMinor:0n,baseCreditMinor:debit?0n:doc.baseAmountMinor,
      ...(foreign?{fxRateNumerator:doc.fxNumerator,fxRateDenominator:doc.fxDenominator,fxRateSource:'PARTY_OPENING_MINOR_V1',fxRateReference:doc.rateReference,fxRateEffectiveAt:now}:{}),
      accountCodeSnapshot:control.code,accountNameSnapshot:control.name,accountTypeSnapshot:control.type,normalBalanceSnapshot:control.normalBalance,partyAccountCodeSnapshot:account.accountCode,partyCodeSnapshot:party.code,partyNameSnapshot:party.displayName},
    {...common,ledgerAccountId:equity.id,currencyCode:doc.baseCurrencyCode,lineKey:'OPENING_EQUITY',lineNumber:2,
      debitMinor:debit?0n:doc.baseAmountMinor,creditMinor:debit?doc.baseAmountMinor:0n,baseDebitMinor:debit?0n:doc.baseAmountMinor,baseCreditMinor:debit?doc.baseAmountMinor:0n,
      accountCodeSnapshot:equity.code,accountNameSnapshot:equity.name,accountTypeSnapshot:equity.type,normalBalanceSnapshot:equity.normalBalance}
  ]})
  if(assigned.count!==2)return fail()
  const result=await tx.partyOpening.create({data:{...doc,journalEntryId:journal.id}})
  if((await tx.accountingPeriod.updateMany({where:{...entity,id:period.id,version:period.version,status:'OPEN',allowAutomaticPosting:true,expectedEntryCount:{lt:MAX}},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalEntryId:journal.id,lastJournalPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  for(const ledger of [control,equity]){
    if((await tx.ledgerAccount.updateMany({where:{...entity,id:ledger.id,version:ledger.version,status:'ACTIVE',allowAutomaticPosting:true},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  }
  if((await tx.partyAccount.updateMany({where:{...entity,id:account.id,version:account.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  await auditPartyOpening(tx,actor,result,proof)
  await verifyPartyOpening(tx,result)
  return result
}
