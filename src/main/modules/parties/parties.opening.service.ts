import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { accountingFailure } from '../accounting/accounting.access'
import { authorizePartyOpening,requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { openingHash,postPartyOpeningBatch,verifyPartyOpening,writeOpening } from './parties.opening.posting'
import type { PartyOpeningScope,PartyOpeningList,PartyOpeningPost,PartyOpeningReverse,PartyOpeningListResult,PartyOpeningRecord } from '../../../shared/contracts/party-opening'
import { readPartyFinancialAccounts } from './parties.financial-account.service'
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000} as const
const fail=():never=>{throw new RpcFault('CONFLICT')}
type Tx=Prisma.TransactionClient
async function canCorrect(tx:Tx,row:{id:string;tenantId:string;legalEntityId:string;branchId:string;partyId:string;partyAccountId:string;amountMinor:bigint;reversesOpeningId:string|null}){
  if(row.reversesOpeningId)return false
  try{
    const scope={tenantId:row.tenantId,legalEntityId:row.legalEntityId,branchId:row.branchId}
    const account=await tx.partyAccount.findFirst({where:{tenantId:row.tenantId,legalEntityId:row.legalEntityId,id:row.partyAccountId,partyId:row.partyId}})
    if(!account)return false
    // Legacy unallocated receipts have no reliable paper target; keep conservative protection.
    if(await tx.payment.count({where:{...scope,partyAccountId:account.id,sourceDocumentType:'CUSTOMER_ACCOUNT',status:'POSTED'}}))return false
    const {readAllocationTarget}=await import('../payments/payments.party-allocation.service')
    const target=await readAllocationTarget(tx,scope,account,'OPENING',row.id,true)
    const summary=(await readPartyFinancialAccounts(tx,scope,[row.partyId])).get(row.partyId)?.find(a=>a.id===account.id)
    return target.view.verified&&target.outstanding===target.total&&target.baseOutstanding===target.baseTotal&&!!summary&&BigInt(summary.balanceMinor)>=row.amountMinor
  }catch{return false}
}
export const partyOpeningService={
  async options(ctx:RpcContext,q:PartyOpeningScope){
    const actor=await authorizePartyOpening(ctx,q,true),db=await connectDatabase()
    return db.$transaction(async tx=>{const scope=await requirePartyOpeningScope(tx,actor,q);return readOpeningCurrencies(tx,scope)},opts)
  },
  async post(ctx:RpcContext,q:PartyOpeningPost){
    const actor=await authorizePartyOpening(ctx,q,true), db=await connectDatabase()
    try{return await db.$transaction(async tx=>{
      await requirePartyOpeningScope(tx,actor,q)
      const party=await tx.party.findFirst({where:{tenantId:actor.tenantId,id:q.partyId,status:'ACTIVE',version:q.partyVersion,mergedIntoPartyId:null,archivedAt:null},select:{id:true}})
      if(!party)return fail()
      const rows=await postPartyOpeningBatch(tx,actor,q.partyId,q,openingHash(['POST',q]))
      return {id:rows[0].id,ids:rows.map(r=>r.id),version:1,status:'POSTED' as const}
    },opts)}catch(e){return accountingFailure(e)}
  },
  async list(ctx:RpcContext,q:PartyOpeningList):Promise<PartyOpeningListResult>{
    const actor=await authorizePartyOpening(ctx,q,false),db=await connectDatabase()
    return db.$transaction(async tx=>{
      const scope=await requirePartyOpeningScope(tx,actor,q)
      if(!await tx.party.findFirst({where:{tenantId:scope.tenantId,id:q.partyId},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
      const summary=(await readPartyFinancialAccounts(tx,scope,[q.partyId])).get(q.partyId)??[]
      if(summary.length>500)throw new RpcFault('UNAVAILABLE')
      const where={...scope,partyId:q.partyId}
      const [rows,total]=await Promise.all([tx.partyOpening.findMany({where,include:{reversedBy:{select:{id:true}}},orderBy:[{postedAt:'desc'},{id:'desc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.partyOpening.count({where})])
      const items:PartyOpeningRecord[]=[]
      const correction=new Map<string,boolean>()
      for(const row of rows){
        await verifyPartyOpening(tx,row)
        if(!correction.has(row.id))correction.set(row.id,await canCorrect(tx,row))
        items.push({id:row.id,accountId:row.partyAccountId,accountType:row.accountType,documentCode:row.documentCode,currencyCode:row.currencyCode,amountMinor:row.amountMinor.toString(),currencyMinorUnits:row.currencyMinorUnits,baseCurrencyCode:row.baseCurrencyCode,baseAmountMinor:row.baseAmountMinor.toString(),baseMinorUnits:row.baseMinorUnits,paperDate:row.paperDate.toISOString().slice(0,10),paperReference:row.paperReference,description:row.description,postedAt:row.postedAt.toISOString(),journalId:row.journalEntryId,reversesOpeningId:row.reversesOpeningId,reversed:Boolean(row.reversedBy),canReverse:!row.reversesOpeningId&&!row.reversedBy&&Boolean(correction.get(row.id))})
      }
      return {accounts:summary,items,total,page:q.page,pageSize:q.pageSize}
    },opts)
  },
  async reverse(ctx:RpcContext,q:PartyOpeningReverse){
    const actor=await authorizePartyOpening(ctx,q,true),db=await connectDatabase(),requestHash=openingHash(['REVERSE',q])
    try{return await db.$transaction(async tx=>{
      const scope=await requirePartyOpeningScope(tx,actor,q)
      const replay=await tx.partyOpening.findMany({where:{tenantId:actor.tenantId,operationId:q.operationId},take:2})
      if(replay.length){
        const r=replay[0]
        if(replay.length!==1||r.requestHash!==requestHash||r.partyId!==q.partyId||r.branchId!==q.branchId||r.legalEntityId!==q.legalEntityId||r.reversesOpeningId!==q.openingId||r.createdById!==actor.userId||r.originDeviceId!==actor.deviceId)return fail()
        await verifyPartyOpening(tx,r)
        return {id:r.id,ids:[r.id],version:1,status:'POSTED' as const}
      }
      const original=await tx.partyOpening.findFirst({where:{...scope,id:q.openingId,partyId:q.partyId,reversesOpeningId:null,reversedBy:null}})
      const party=await tx.party.findFirst({where:{tenantId:scope.tenantId,id:q.partyId,status:'ACTIVE',archivedAt:null,mergedIntoPartyId:null},select:{id:true,code:true,displayName:true}})
      if(!original||!party||!await canCorrect(tx,original))return fail()
      await verifyPartyOpening(tx,original)
      const row=await writeOpening(tx,actor,scope,party,{accountType:original.accountType,currencyCode:original.currencyCode,paperReference:original.paperReference,description:q.reason},q.operationId,0,requestHash,new Date(),{currencyMinorUnits:original.currencyMinorUnits,baseMinorUnits:original.baseMinorUnits,baseCurrencyCode:original.baseCurrencyCode,amountMinor:original.amountMinor,baseAmountMinor:original.baseAmountMinor,fxNumerator:original.fxNumerator,fxDenominator:original.fxDenominator,rateReference:original.rateReference,paperDate:original.paperDate,reversesOpeningId:original.id})
      if(row.partyAccountId!==original.partyAccountId)return fail()
      return {id:row.id,ids:[row.id],version:1,status:'POSTED' as const}
    },opts)}catch(e){return accountingFailure(e)}
  }
}
