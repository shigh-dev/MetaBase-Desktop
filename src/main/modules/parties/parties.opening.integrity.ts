import { createHash } from 'node:crypto'
import type { Prisma, PartyOpening, JournalEntry, JournalLine } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { hasPartyOpeningAudit } from './parties.financial-account.audit'
type Tx=Prisma.TransactionClient
const fail=():never=>{throw new RpcFault('CONFLICT')}
export function openingHash(value:unknown):string{
  return createHash('sha256').update(JSON.stringify(value,(_,v:unknown)=>typeof v==='bigint'?v.toString():v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)).digest('hex')
}
export function openingProof(row:Omit<PartyOpening,'journalEntryId'>,controlId:string,equityId:string):string {
  return openingHash([row.id,row.tenantId,row.legalEntityId,row.branchId,row.partyId,row.partyAccountId,row.accountType,row.currencyCode,row.currencyMinorUnits,row.baseCurrencyCode,row.baseMinorUnits,row.amountMinor,row.baseAmountMinor,row.fxNumerator,row.fxDenominator,row.rateReference,row.paperDate.toISOString(),row.paperReference,row.description,row.documentCode,row.operationId,row.rowIndex,row.requestHash,row.reversesOpeningId,row.createdById,row.originDeviceId,row.postedAt.toISOString(),row.version,controlId,equityId])
}
export function verifyOpeningJournal(row:PartyOpening,j:JournalEntry&{lines:JournalLine[]}):boolean{
  const part=j.lines.find(l=>l.lineKey==='PARTY_OPENING'),eq=j.lines.find(l=>l.lineKey==='OPENING_EQUITY')
  if(!part||!eq||j.lines.length!==2||part.ledgerAccountId===eq.ledgerAccountId)return false
  const debit=(row.accountType==='RECEIVABLE')!==Boolean(row.reversesOpeningId)
  const foreign=row.currencyCode!==row.baseCurrencyCode
  const proof=openingProof(row,part.ledgerAccountId,eq.ledgerAccountId)
  const converted=row.fxNumerator>0n&&row.fxDenominator>0n?(row.amountMinor*row.fxNumerator+row.fxDenominator/2n)/row.fxDenominator:0n
  return row.amountMinor>0n&&converted===row.baseAmountMinor&&row.baseAmountMinor>0n&&
    j.id===row.journalEntryId&&j.tenantId===row.tenantId&&j.legalEntityId===row.legalEntityId&&j.branchId===row.branchId&&j.sourceType==='PARTY_OPENING'&&j.status==='POSTED'&&j.type==='OPENING'&&
    j.sourceDocumentId===row.id&&j.sourceDocumentNumber===row.documentCode&&j.postingHash===proof&&j.calculationHash===proof&&
    j.idempotencyKey===`party-opening:${row.id}`&&j.baseCurrencyCode===row.baseCurrencyCode&&j.baseDebitMinor===row.baseAmountMinor&&j.baseCreditMinor===row.baseAmountMinor&&
    j.lineCount===2&&j.postedLineCount===2&&j.postedAt?.getTime()===row.postedAt.getTime()&&j.postedById===row.createdById&&
    j.approvalReference===`PARTY_OPENING:${proof}`&&part.partyAccountId===row.partyAccountId&&eq.partyAccountId===null&&
    part.sourceDocumentType==='PARTY_OPENING'&&eq.sourceDocumentType==='PARTY_OPENING'&&part.sourceDocumentId===row.id&&eq.sourceDocumentId===row.id&&
    part.currencyCode===row.currencyCode&&eq.currencyCode===row.baseCurrencyCode&&
    part.debitMinor===(debit?row.amountMinor:0n)&&part.creditMinor===(debit?0n:row.amountMinor)&&
    part.baseDebitMinor===(debit?row.baseAmountMinor:0n)&&part.baseCreditMinor===(debit?0n:row.baseAmountMinor)&&
    (foreign?part.fxRateNumerator===row.fxNumerator&&part.fxRateDenominator===row.fxDenominator:part.fxRateNumerator===null&&part.fxRateDenominator===null&&row.fxNumerator===1n&&row.fxDenominator===1n)&&
    eq.debitMinor===(debit?0n:row.baseAmountMinor)&&eq.creditMinor===(debit?row.baseAmountMinor:0n)&&eq.baseDebitMinor===eq.debitMinor&&eq.baseCreditMinor===eq.creditMinor&&eq.fxRateNumerator===null&&eq.fxRateDenominator===null
}
export async function verifyPartyOpening(tx:Tx,row:PartyOpening):Promise<void>{
  const journal=await tx.journalEntry.findFirst({where:{tenantId:row.tenantId,legalEntityId:row.legalEntityId,id:row.journalEntryId},include:{lines:true}})
  if(!journal||!verifyOpeningJournal(row,journal))return fail()
  if(!await hasPartyOpeningAudit(tx,row,journal.postingHash))return fail()
  if(row.reversesOpeningId){
    const original=await tx.partyOpening.findFirst({where:{id:row.reversesOpeningId,tenantId:row.tenantId,legalEntityId:row.legalEntityId,branchId:row.branchId,partyId:row.partyId,partyAccountId:row.partyAccountId,reversesOpeningId:null}})
    if(!original||original.amountMinor!==row.amountMinor||original.baseAmountMinor!==row.baseAmountMinor||original.currencyCode!==row.currencyCode||original.fxNumerator!==row.fxNumerator||original.fxDenominator!==row.fxDenominator)return fail()
  }
}
