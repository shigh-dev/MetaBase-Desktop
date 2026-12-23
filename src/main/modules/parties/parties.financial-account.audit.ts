import { createHash } from 'node:crypto'
import type { Prisma,PartyOpening } from '../../../../generated/prisma/client'
import type { PartiesActor } from './parties.permissions'
import { audit } from '../purchasing/purchasing.invoices.accounting-setup'
const snapshot=(row:PartyOpening,proof:string)=>({status:'POSTED',partyOpeningId:row.id,postingHash:proof,amountMinor:row.amountMinor.toString(),baseAmountMinor:row.baseAmountMinor.toString(),currencyCode:row.currencyCode,correction:Boolean(row.reversesOpeningId)})
export async function auditPartyOpening(tx:Prisma.TransactionClient,actor:PartiesActor,row:PartyOpening,proof:string){
  await audit(tx,actor,row.legalEntityId,'JOURNAL_ENTRY',row.journalEntryId,null,snapshot(row,proof),null,1,true,row.branchId)
}
// Checks posting evidence, not a claim that the entire audit chain has been verified.
export async function hasPartyOpeningAudit(tx:Prisma.TransactionClient,row:PartyOpening,proof:string|null):Promise<boolean>{
  if(!proof)return false
  const events=await tx.auditEvent.findMany({where:{tenantId:row.tenantId,legalEntityId:row.legalEntityId,branchId:row.branchId,resourceType:'JOURNAL_ENTRY',resourceId:row.journalEntryId,actionCode:'OPENING_JOURNAL_POST',isFinancialEvent:true,outcome:'SUCCESS',actorUserId:row.createdById,originDeviceId:row.originDeviceId},select:{afterSnapshot:true,afterStateHash:true,eventHash:true},take:2})
  if(events.length!==1||!events[0].eventHash||!events[0].afterStateHash)return false
  const state=events[0].afterSnapshot,expected=snapshot(row,proof)
  if(!state||typeof state!=='object'||Array.isArray(state))return false
  const hash=createHash('sha256').update(JSON.stringify(state,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x)).digest('hex')
  return hash===events[0].afterStateHash&&Object.keys(state).length===Object.keys(expected).length&&Object.entries(expected).every(([key,value])=>state[key]===value)
}
