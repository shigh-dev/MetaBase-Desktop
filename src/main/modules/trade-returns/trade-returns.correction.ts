import {randomUUID} from 'node:crypto'
import type {AuthorizedFeatureActor} from '../../platform/authorization/feature.authorization'
import {fail,MAX,readSettlementAccount,requireSettlementAccount,type Tx,type Scope} from '../payments/payments.party-settlements.integrity'
import {readAllocationTarget} from '../payments/payments.party-allocation.service'
import {preparePartyOpeningPeriod} from '../accounting/accounting.party-opening.setup'
import {paymentWorkflowDigest as digest,appendPaymentWorkflowAudit} from '../payments/payments.workflow.audit'
import {appendStockLedgerMovement} from '../inventory/inventory.stock-ledger.service'
import {readVerifiedWeightedAverageStock} from '../inventory/inventory.weighted-average-cost.service'
import {balanceIdentityWhere} from '../inventory/inventory.balances.projection'
import {verifyPaperReturn} from './trade-returns.integrity'
import {correctionHash,verifyPaperCorrection,PAPER_CORRECTION_MARKER} from './trade-returns.correction.integrity'
import type {PaperReturnCorrectionRequest} from '../../../shared/contracts/legacy-trade-evidence'
import type {StockMovementDraft} from '../../../shared/contracts/stock-movements'

export async function correctPaperReturn(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PaperReturnCorrectionRequest){
 const requestHash=digest([scope,actor.userId,actor.deviceId,q]),r=await tx.legacyTradeReturn.findUnique({where:{id:q.returnId},include:{correction:true,evidence:{include:{opening:{include:{reversedBy:true}}}}}})
 if(!r)return fail()
 const e=r.evidence,o=e.opening
 if(o.tenantId!==scope.tenantId||o.legalEntityId!==scope.legalEntityId||o.branchId!==scope.branchId||o.reversesOpeningId||o.reversedBy)return fail()
 if(r.correction){
  const c=r.correction
  if(c.requestHash!==requestHash||c.operationId!==q.operationId)return fail()
  await verifyPaperCorrection(tx,c,r,e,o)
  return {id:c.id,returnId:r.id,reference:c.reference,openingAfterMinor:c.openingAfterMinor.toString(),journalId:c.journalId}
 }
 if(await tx.legacyTradeReturnCorrection.findUnique({where:{operationId:q.operationId}}))return fail()
 const now=new Date(),proof=await verifyPaperReturn(tx,r,e,o)
 const last=await tx.legacyTradeReturn.findFirst({where:{evidenceId:e.id,correction:null},orderBy:[{postedAt:'desc'},{id:'desc'}],select:{id:true}})
 if(last?.id!==r.id||now<=r.postedAt)return fail()
 const {account,view}=await readSettlementAccount(tx,scope,o.partyAccountId);requireSettlementAccount(account)
 const target=await readAllocationTarget(tx,scope,account,'OPENING',o.id)
 const before=target.outstanding,after=before+r.amountMinor,accountAfter=BigInt(view.balanceMinor)+r.amountMinor
 if(after>target.total||accountAfter>MAX||account.ledgerAccountId!==proof.j.lines.find(l=>l.lineKey==='PARTY')?.ledgerAccountId)return fail()
 const identity={...scope,warehouseId:e.warehouseId,productId:e.productId,productVariantId:e.productVariantId,unitId:e.unitId,storageLocationId:null,storageBinId:null,lotId:null}
 const balance=await tx.stockBalance.findFirst({where:balanceIdentityWhere(identity)})
 if(!balance||balance.lastMovementId!==proof.m.id||balance.status!=='CURRENT')return fail()
 const stock=await readVerifiedWeightedAverageStock(tx,actor,{...identity,conversionNumerator:'1',conversionDenominator:'1',effectiveAt:now.toISOString()})
 const delta=-proof.m.quantityDeltaScaled
 const nextQuantity=stock.quantityScaled+delta,nextValue=stock.valueMinor+(delta>0n?r.costMinor:-r.costMinor)
 if(nextQuantity<0n||nextQuantity>MAX||nextValue<0n||nextValue>MAX||stock.lastMovementPostedAt>=now||stock.currencyCode!==o.currencyCode||stock.quantityScale!==e.quantityScale||delta<0n&&(stock.availableQuantityScaled< -delta||stock.valueMinor<r.costMinor)||stock.quantityScaled+delta===0n&&stock.valueMinor+(delta>0n?r.costMinor:-r.costMinor)!==0n)return fail()
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const ledgers=await tx.ledgerAccount.findMany({where:{...entity,id:{in:proof.j.lines.map(l=>l.ledgerAccountId)}}})
 if(ledgers.length!==proof.j.lines.length||ledgers.some(a=>a.archivedAt||a.status!=='ACTIVE'||!a.isPostable||!a.allowAutomaticPosting||a.version>=2147483647))return fail()
 const period=await preparePartyOpeningPeriod(tx,actor,scope,o.currencyCode,now),id=randomUUID(),journalId=randomUUID(),movementId=randomUUID(),date=now.toISOString(),scale=e.quantityScale
 const draft:StockMovementDraft={...identity,serialNumberId:null,movementType:'REVERSAL',sourceType:'OTHER',sourceEventId:id,sourceDocumentId:id,sourceLineKey:'PAPER-CORRECTION',movementIndex:0,sourceAggregateVersion:1,quantityDeltaScaled:delta.toString(),quantityScale:scale,baseQuantityDeltaScaled:delta.toString(),baseQuantityScale:scale,conversionNumerator:'1',conversionDenominator:'1',occurredAt:date,effectiveAt:date,reversesMovementId:proof.m.id,reversalReasonCode:'PAPER_RETURN_CORRECTION'}
 const {movement}=await appendStockLedgerMovement(tx,draft,{...identity,id:movementId,serialNumberId:null,movementType:'REVERSAL',sourceType:'OTHER',sourceEventId:id,sourceDocumentId:id,sourceLineKey:'PAPER-CORRECTION',movementIndex:0,sourceAggregateVersion:1,sourceDocumentNumber:q.reference,quantityDeltaScaled:delta,quantityScale:scale,baseQuantityDeltaScaled:delta,baseQuantityScale:scale,conversionNumerator:1n,conversionDenominator:1n,totalCostMinor:r.costMinor,costCurrencyCode:o.currencyCode,valuationMethodSnapshot:'WEIGHTED_AVERAGE',occurredAt:now,effectiveAt:now,postedAt:now,actorUserId:actor.userId,originDeviceId:actor.deviceId,originBranchId:scope.branchId,reversesMovementId:proof.m.id,reversalReasonCode:'PAPER_RETURN_CORRECTION'})
 await tx.journalEntry.create({data:{...scope,id:journalId,accountingPeriodId:period.id,baseCurrencyCode:o.currencyCode,entryCode:'PTC-'+id,type:'AUTOMATIC',status:'POSTED',sourceType:'OTHER',sourceDocumentId:id,sourceDocumentNumber:q.reference,sourceAggregateVersion:1,reversesJournalEntryId:proof.j.id,description:q.description,accountingDate:now,documentDate:now,effectiveAt:now,baseDebitMinor:proof.j.baseCreditMinor,baseCreditMinor:proof.j.baseDebitMinor,lineCount:proof.j.lines.length,postedLineCount:proof.j.lines.length,isSystemGenerated:true,requiresApproval:true,approvedAt:now,approvedById:actor.userId,approvalReference:PAPER_CORRECTION_MARKER+':'+requestHash,calculationHash:requestHash,idempotencyKey:'paper-correction:'+id,postedAt:now,postedById:actor.userId,createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}})
 for(const l of proof.j.lines){
  const a=ledgers.find(x=>x.id===l.ledgerAccountId)
  if(!a||a.code!==l.accountCodeSnapshot||a.type!==l.accountTypeSnapshot||a.normalBalance!==l.normalBalanceSnapshot)return fail()
  await tx.journalLine.create({data:{...entity,journalEntryId:journalId,ledgerAccountId:a.id,partyAccountId:l.partyAccountId,currencyCode:o.currencyCode,lineKey:l.lineKey,lineNumber:l.lineNumber,source:'SYSTEM',debitMinor:l.creditMinor,creditMinor:l.debitMinor,baseDebitMinor:l.baseCreditMinor,baseCreditMinor:l.baseDebitMinor,accountCodeSnapshot:a.code,accountNameSnapshot:a.name,accountTypeSnapshot:a.type,normalBalanceSnapshot:a.normalBalance,partyAccountCodeSnapshot:l.partyAccountCodeSnapshot,sourceDocumentType:PAPER_CORRECTION_MARKER,sourceDocumentId:id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})
  if((await tx.ledgerAccount.updateMany({where:{...entity,id:a.id,version:a.version,status:'ACTIVE'},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 }
 if((await tx.accountingPeriod.updateMany({where:{...entity,id:period.id,version:period.version,status:'OPEN'},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalPostedAt:now,lastJournalEntryId:journalId,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 if((await tx.partyAccount.updateMany({where:{...entity,id:account.id,version:account.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 const journal=await tx.journalEntry.findFirst({where:{...scope,id:journalId},include:{lines:true}});if(!journal)return fail()
 const record={id,returnId:r.id,operationId:q.operationId,reference:q.reference,description:q.description,openingBeforeMinor:before,openingAfterMinor:after,journalId,movementId,requestHash,actorId:actor.userId,deviceId:actor.deviceId,postedAt:now}
 const postingHash=correctionHash(record,r,journal,movement)
 await tx.journalEntry.update({where:{id:journalId},data:{postingHash}})
 const c=await tx.legacyTradeReturnCorrection.create({data:{...record,postingHash}})
 await appendPaymentWorkflowAudit(tx,actor,{...scope,resourceType:'JOURNAL_ENTRY',resourceId:journalId,actionCode:'PAPER_TRADE_RETURN_CORRECT',beforeVersion:null,beforeStatus:null,afterVersion:1,afterStatus:'POSTED',fields:['status','amountMinor'],postingFingerprint:postingHash})
 await verifyPaperCorrection(tx,c,r,e,o)
 const verifiedStock=await readVerifiedWeightedAverageStock(tx,actor,{...identity,conversionNumerator:'1',conversionDenominator:'1',effectiveAt:now.toISOString()})
 if(verifiedStock.quantityScaled!==nextQuantity||verifiedStock.valueMinor!==nextValue||verifiedStock.lastMovementPostedAt.getTime()!==now.getTime())return fail()
 const updated=await readAllocationTarget(tx,scope,account,'OPENING',o.id)
 if(updated.outstanding!==after||BigInt((await readSettlementAccount(tx,scope,account.id)).view.balanceMinor)!==accountAfter)return fail()
 return {id,returnId:r.id,reference:q.reference,openingAfterMinor:after.toString(),journalId}
}
