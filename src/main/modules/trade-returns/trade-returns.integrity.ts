import {paymentWorkflowDigest as digest} from '../payments/payments.workflow.audit'
import { fail,type Tx,type Scope } from '../payments/payments.party-settlements.integrity'
import type {LegacyTradeEvidence,LegacyTradeReturn,PartyOpening,JournalEntry,JournalLine,StockMovement} from '../../../../generated/prisma/client'
export const PAPER_RETURN_MARKER='PAPER_TRADE_RETURN_V1'
export function paperSourceHash(e:Pick<LegacyTradeEvidence,'openingId'|'reference'|'lineNumber'|'paperDate'|'productId'|'productVariantId'|'warehouseId'|'unitId'|'quantityScale'|'quantityScaled'|'amountMinor'|'costMinor'|'description'>){
 return digest([e.openingId,e.reference,e.lineNumber,e.paperDate.toISOString(),e.productId,e.productVariantId,e.warehouseId,e.unitId,e.quantityScale,e.quantityScaled.toString(),e.amountMinor.toString(),e.costMinor.toString(),e.description])
}
export function paperPostingHash(r:Omit<LegacyTradeReturn,'postingHash'>,e:LegacyTradeEvidence,j:JournalEntry & {lines:JournalLine[]},m:StockMovement){
 return digest([PAPER_RETURN_MARKER,r.id,r.operationId,r.reference,r.description,r.quantityScaled.toString(),r.amountMinor.toString(),r.costMinor.toString(),r.openingBeforeMinor.toString(),r.openingAfterMinor.toString(),r.requestHash,r.actorId,r.deviceId,r.postedAt.toISOString(),e.evidenceHash,j.id,j.entryCode,j.accountingPeriodId,j.baseCurrencyCode,j.baseDebitMinor.toString(),j.baseCreditMinor.toString(),j.postedById,j.postedAt?.toISOString()??null,
 [...j.lines].sort((a,b)=>a.lineNumber-b.lineNumber).map(l=>[l.id,l.lineKey,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString()]),
 m.id,m.eventId,m.movementType,m.sourceType,m.sourceDocumentId,m.quantityDeltaScaled.toString(),m.baseQuantityDeltaScaled.toString(),m.totalCostMinor?.toString()??null,m.costCurrencyCode,m.postedAt.toISOString()])
}
export async function verifyPaperReturn(tx:Tx,r:LegacyTradeReturn,e:LegacyTradeEvidence,o:PartyOpening){
 const scope={tenantId:o.tenantId,legalEntityId:o.legalEntityId,branchId:o.branchId},sales=o.accountType==='RECEIVABLE'
 const [j,m,events]=await Promise.all([tx.journalEntry.findFirst({where:{...scope,id:r.journalId},include:{lines:true}}),tx.stockMovement.findFirst({where:{...scope,id:r.movementId}}),tx.auditEvent.findMany({where:{...scope,resourceType:'JOURNAL_ENTRY',resourceId:r.journalId,actionCode:'PAPER_TRADE_RETURN_POST',outcome:'SUCCESS',actorUserId:r.actorId,originDeviceId:r.deviceId},take:2})])
 if(!j||!m||events.length!==1||e.openingId!==o.id||r.evidenceId!==e.id||e.evidenceHash!==paperSourceHash(e)||r.amountMinor<=0n||r.costMinor<=0n||r.quantityScaled<=0n||r.openingAfterMinor<0n||r.openingBeforeMinor-r.openingAfterMinor!==r.amountMinor||r.openingBeforeMinor>o.amountMinor||r.quantityScaled>e.quantityScaled||r.amountMinor>e.amountMinor||r.costMinor>e.costMinor||o.currencyCode!==o.baseCurrencyCode||j.status!=='POSTED'||j.sourceType!=='OTHER'||j.sourceDocumentId!==r.id||j.sourceDocumentNumber!==r.reference||j.approvalReference!==PAPER_RETURN_MARKER+':'+r.requestHash||j.postedById!==r.actorId||j.postedAt?.getTime()!==r.postedAt.getTime()||j.baseCurrencyCode!==o.currencyCode||j.reversedAt||j.reversesJournalEntryId||j.lines.length!==(sales?4:2)||j.lineCount!==j.lines.length||j.postedLineCount!==j.lines.length||m.sourceType!=='OTHER'||m.sourceDocumentId!==r.id||m.sourceEventId!==r.id||m.movementType!==(sales?'SALES_RETURN_RECEIPT':'PURCHASE_RETURN_ISSUE')||m.productId!==e.productId||m.productVariantId!==e.productVariantId||m.warehouseId!==e.warehouseId||m.unitId!==e.unitId||m.quantityScale!==e.quantityScale||m.baseQuantityScale!==e.quantityScale||m.quantityDeltaScaled!==(sales?r.quantityScaled:-r.quantityScaled)||m.baseQuantityDeltaScaled!==m.quantityDeltaScaled||m.conversionNumerator!==1n||m.conversionDenominator!==1n||m.totalCostMinor!==r.costMinor||m.costCurrencyCode!==o.currencyCode||m.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||m.reversesMovementId||m.postedAt.getTime()!==r.postedAt.getTime()||!events[0].eventHash||!events[0].isFinancialEvent)return fail()
 const control=j.lines.find(l=>l.lineKey==='PARTY'),inv=j.lines.find(l=>l.lineKey==='INVENTORY'),rev=j.lines.find(l=>l.lineKey==='REVENUE'),cogs=j.lines.find(l=>l.lineKey==='COGS')
 if(!control||!inv||control.partyAccountId!==o.partyAccountId||control.debitMinor!==(sales?0n:r.amountMinor)||control.creditMinor!==(sales?r.amountMinor:0n)||inv.accountCodeSnapshot!=='PUR-INV'||inv.partyAccountId!==null||inv.debitMinor!==(sales?r.costMinor:0n)||inv.creditMinor!==(sales?0n:r.costMinor)||sales&&(!rev||!cogs||rev.accountCodeSnapshot!=='SAL-REV'||cogs.accountCodeSnapshot!=='SAL-COGS'||rev.debitMinor!==r.amountMinor||rev.creditMinor!==0n||cogs.creditMinor!==r.costMinor||cogs.debitMinor!==0n)||!sales&&r.amountMinor!==r.costMinor)return fail()
 const total=j.lines.reduce((a,l)=>a+l.debitMinor,0n)
 if(j.lines.some(l=>l.currencyCode!==o.currencyCode||l.debitMinor!==l.baseDebitMinor||l.creditMinor!==l.baseCreditMinor||l.sourceDocumentType!==PAPER_RETURN_MARKER||l.sourceDocumentId!==r.id||l.debitMinor<0n||l.creditMinor<0n||(l.debitMinor===0n)===(l.creditMinor===0n))||total!==j.lines.reduce((a,l)=>a+l.creditMinor,0n)||total!==j.baseDebitMinor||total!==j.baseCreditMinor||j.postingHash!==r.postingHash||paperPostingHash(r,e,j,m)!==r.postingHash||events[0].afterStateHash!==digest({version:1,status:'POSTED',postingFingerprint:r.postingHash}))return fail()
 const correction=await tx.legacyTradeReturnCorrection.findUnique({where:{returnId:r.id}})
 const [journals,reversals]=await Promise.all([tx.journalEntry.findMany({where:{tenantId:o.tenantId,legalEntityId:o.legalEntityId,reversesJournalEntryId:j.id},select:{id:true},take:2}),tx.stockMovement.findMany({where:{tenantId:o.tenantId,reversesMovementId:m.id},select:{id:true},take:2})])
 if(correction?(journals.length!==1||journals[0].id!==correction.journalId||reversals.length!==1||reversals[0].id!==correction.movementId):(journals.length!==0||reversals.length!==0))return fail()
 return {j,m}
}
export async function readPaperReturnCredits(tx:Tx,scope:Scope,openingId:string){
 const o=await tx.partyOpening.findFirst({where:{...scope,id:openingId}})
 if(!o)return fail()
 const evidence=await tx.legacyTradeEvidence.findMany({where:{openingId},include:{returns:{orderBy:[{postedAt:'asc'},{id:'asc'}],take:1001,include:{correction:true}}},take:1001})
 if(evidence.length>1000)return fail()
 let total=0n
 for(const e of evidence){
  if(e.returns.length>1000||e.evidenceHash!==paperSourceHash(e))return fail()
  let qty=0n,amount=0n,cost=0n
  const events=e.returns.flatMap(r=>[{r,correction:false,date:r.postedAt},...(r.correction?[{r,correction:true,date:r.correction.postedAt}]:[])]).sort((a,b)=>a.date.getTime()-b.date.getTime())
  const active:string[]=[]
  let last=-1
  for(const event of events){
   const r=event.r
   if(event.date.getTime()<=last)return fail()
   last=event.date.getTime()
   if(event.correction){
    if(!r.correction||active.pop()!==r.id)return fail()
    await (await import('./trade-returns.correction.integrity')).verifyPaperCorrection(tx,r.correction,r,e,o)
    qty-=r.quantityScaled;amount-=r.amountMinor;cost-=r.costMinor
   }else{
    await verifyPaperReturn(tx,r,e,o)
    const {paperReturnAmounts}=await import('../../../shared/contracts/legacy-trade-evidence')
    const expected=paperReturnAmounts({quantityScaled:e.quantityScaled.toString(),amountMinor:e.amountMinor.toString(),costMinor:e.costMinor.toString()},qty,r.quantityScaled)
    if(expected.amount!==r.amountMinor||expected.cost!==r.costMinor)return fail()
    active.push(r.id);qty+=r.quantityScaled;amount+=r.amountMinor;cost+=r.costMinor
   }
  }
  if(qty>e.quantityScaled||amount>e.amountMinor||cost>e.costMinor)return fail()
  total+=amount
 }
 if(total>o.amountMinor||o.reversesOpeningId&&total!==0n)return fail()
 return total
}
export async function readPaperMovementValue(tx:Tx,m:StockMovement,currency:string){
 const r=await tx.legacyTradeReturn.findUnique({where:{movementId:m.id},include:{evidence:{include:{opening:true}}}})
 if(!r||r.evidence.opening.currencyCode!==currency)return fail()
 await verifyPaperReturn(tx,r,r.evidence,r.evidence.opening)
 return r.costMinor
}
