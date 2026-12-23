import {randomUUID} from 'node:crypto'
import type {AuthorizedFeatureActor} from '../../platform/authorization/feature.authorization'
import {fail,MAX,readSettlementAccount,requireSettlementAccount,type Tx,type Scope} from '../payments/payments.party-settlements.integrity'
import {readAllocationTarget} from '../payments/payments.party-allocation.service'
import {preparePartyOpeningPeriod} from '../accounting/accounting.party-opening.setup'
import {paymentWorkflowDigest as digest,appendPaymentWorkflowAudit} from '../payments/payments.workflow.audit'
import {appendStockLedgerMovement} from '../inventory/inventory.stock-ledger.service'
import {readVerifiedWeightedAverageStock,allocateWeightedAverageIssueCost} from '../inventory/inventory.weighted-average-cost.service'
import {balanceIdentityWhere} from '../inventory/inventory.balances.projection'
import {paperReturnAmounts,type PaperReturnPreviewRequest,type PaperReturnPost,type PaperReturnPreview,type PaperReturnResult} from '../../../shared/contracts/legacy-trade-evidence'
import {paperSourceHash,paperPostingHash,verifyPaperReturn,PAPER_RETURN_MARKER} from './trade-returns.integrity'
import type {StockMovementDraft} from '../../../shared/contracts/stock-movements'
export async function preparePaperReturn(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PaperReturnPreviewRequest,now:Date){
 const s=q.source,opening=await tx.partyOpening.findFirst({where:{...scope,id:s.openingId,reversesOpeningId:null,reversedBy:null},include:{party:{select:{displayName:true}}}})
 if(!opening||opening.currencyCode!==opening.baseCurrencyCode||new Date(s.paperDate)>opening.postedAt)return fail()
 const {account,view}=await readSettlementAccount(tx,scope,opening.partyAccountId);requireSettlementAccount(account)
 const target=await readAllocationTarget(tx,scope,account,'OPENING',opening.id)
 const sales=opening.accountType==='RECEIVABLE',direction=sales?'SALES' as const:'PURCHASE' as const
 const data={openingId:opening.id,reference:s.reference,lineNumber:s.lineNumber,paperDate:new Date(s.paperDate),productId:s.productId,productVariantId:s.productVariantId,warehouseId:s.warehouseId,unitId:s.unitId,quantityScale:s.quantityScale,quantityScaled:BigInt(s.quantityScaled),amountMinor:BigInt(s.amountMinor),costMinor:BigInt(s.costMinor),description:s.description}
 const sourceHash=paperSourceHash(data)
 if(await tx.legacyTradeEvidence.findFirst({where:{reference:s.reference,lineNumber:s.lineNumber,openingId:{not:opening.id},opening:{...scope,partyId:opening.partyId,accountType:opening.accountType}},select:{id:true}}))return fail()
 const existing=await tx.legacyTradeEvidence.findUnique({where:{openingId_reference_lineNumber:{openingId:opening.id,reference:s.reference,lineNumber:s.lineNumber}},include:{returns:{take:1001,orderBy:[{postedAt:'asc'},{id:'asc'}],include:{correction:true}}}})
 if(existing&&(existing.evidenceHash!==sourceHash||existing.returns.length>1000||existing.returns.some(r=>r.reference===q.reference||r.postedAt>=now||!!r.correction&&r.correction.postedAt>=now)))return fail()
 const used=existing?.returns.reduce((a,r)=>a+(r.correction?0n:r.quantityScaled),0n)??0n,qty=BigInt(q.quantityScaled)
 const {amount,cost}=paperReturnAmounts(s,used,qty)
 if(amount<=0n||cost<=0n||amount>target.outstanding||amount>BigInt(view.balanceMinor)||!sales&&amount!==cost||amount+cost>MAX)return fail()
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const [product,variant,unit,warehouse,control,inventory,revenue,cogs]=await Promise.all([
  tx.product.findFirst({where:{tenantId:scope.tenantId,id:s.productId,status:'ACTIVE',trackInventory:true,isReturnable:true,trackLots:false,trackSerialNumbers:false,requiresExpiryDate:false,baseUnitId:s.unitId}}),
  tx.productVariant.findFirst({where:{tenantId:scope.tenantId,id:s.productVariantId,productId:s.productId,status:'ACTIVE',isReturnable:true}}),
  tx.unit.findFirst({where:{id:s.unitId,status:'ACTIVE',quantityScale:s.quantityScale}}),
  tx.warehouse.findFirst({where:{...scope,id:s.warehouseId,status:'ACTIVE',archivedAt:null,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false,...(sales?{allowReceiving:true}:{allowShipping:true})}}),
  tx.ledgerAccount.findFirst({where:{...entity,id:account.ledgerAccountId??''}}),
  tx.ledgerAccount.findFirst({where:{...entity,code:'PUR-INV',sourceKey:'METABASE:PURCHASE_ACCOUNTING_V1'}}),
  sales?tx.ledgerAccount.findFirst({where:{...entity,code:'SAL-REV',sourceKey:'METABASE:SALES_ACCOUNTING_V1'}}):null,
  sales?tx.ledgerAccount.findFirst({where:{...entity,code:'SAL-COGS',sourceKey:'METABASE:SALES_ACCOUNTING_V1'}}):null])
 if(!product||!variant||!unit||!warehouse||!control||!inventory||sales&&(!revenue||!cogs)||control.type!==(sales?'ASSET':'LIABILITY')||control.normalBalance!==(sales?'DEBIT':'CREDIT')||!control.requiresPartyAccount||inventory.type!=='ASSET'||inventory.normalBalance!=='DEBIT'||inventory.requiresPartyAccount||revenue&&(revenue.type!=='REVENUE'||revenue.normalBalance!=='CREDIT'||revenue.requiresPartyAccount)||cogs&&(cogs.type!=='COST_OF_GOODS_SOLD'||cogs.normalBalance!=='DEBIT'||cogs.requiresPartyAccount))return fail()
 const ledgers=[control,inventory,...(sales?[revenue!,cogs!]:[])]
 if(new Set(ledgers.map(l=>l.id)).size!==ledgers.length||ledgers.some(l=>l.status!=='ACTIVE'||l.archivedAt||!l.isPostable||!l.allowAutomaticPosting||l.isCashAccount||l.isBankAccount||l.isTaxAccount||l.version>=2147483647||!(l.currencyPolicy==='BASE_ONLY'||l.currencyPolicy==='SPECIFIC_CURRENCY'&&l.currencyCode===opening.currencyCode)))return fail()
 const identity={...scope,warehouseId:s.warehouseId,productId:s.productId,productVariantId:s.productVariantId,unitId:s.unitId,storageLocationId:null,storageBinId:null,lotId:null}
 const balance=await tx.stockBalance.findFirst({where:balanceIdentityWhere(identity)})
 if(!balance||balance.status!=='CURRENT'||balance.quantityScale!==s.quantityScale||balance.sourceLedgerHash||balance.inventoryValueMinor!==null||balance.valuationCurrencyCode!==null||balance.valuationMethodSnapshot!==null)return fail()
 // Issue only at verified weighted average; never invent a price-variance journal.
 if(!sales&&BigInt(balance.availableQuantityScaled)<qty)return fail()
 const stock=await readVerifiedWeightedAverageStock(tx,actor,{...identity,conversionNumerator:'1',conversionDenominator:'1',effectiveAt:now.toISOString()})
 if(stock.lastMovementPostedAt>=now||stock.currencyCode!==opening.currencyCode||stock.quantityScale!==s.quantityScale||!sales&&(stock.availableQuantityScaled<qty||allocateWeightedAverageIssueCost(stock.valueMinor,stock.quantityScaled,qty)!==cost))return fail()
 const fingerprint=digest([scope,sourceHash,q.quantityScaled,q.reference,q.description,opening.requestHash,account.version,view.balanceMinor,target.outstanding.toString(),used.toString(),existing?.id??null,balance.id,balance.projectionVersion,balance.lastMovementId,ledgers.map(l=>[l.id,l.version])])
 const preview:PaperReturnPreview={direction,partyName:opening.party.displayName,productName:product.name,currencyCode:opening.currencyCode,minorUnits:opening.currencyMinorUnits,amountMinor:amount.toString(),costMinor:cost.toString(),quantityRemaining:(BigInt(s.quantityScaled)-used).toString(),openingBeforeMinor:target.outstanding.toString(),openingAfterMinor:(target.outstanding-amount).toString(),fingerprint}
 return {opening,account,view,target,data,sourceHash,existing,qty,used,amount,cost,identity,balance,control,inventory,revenue,cogs,ledgers,sales,preview}
}
export async function postPaperReturn(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PaperReturnPost):Promise<PaperReturnResult>{
 const requestHash=digest([scope,actor.userId,actor.deviceId,q]),old=await tx.legacyTradeReturn.findUnique({where:{operationId:q.operationId},include:{evidence:{include:{opening:true}}}})
 if(old){
  const o=old.evidence.opening
  if(o.tenantId!==scope.tenantId||o.legalEntityId!==scope.legalEntityId||o.branchId!==scope.branchId||old.requestHash!==requestHash)return fail()
  await verifyPaperReturn(tx,old,old.evidence,o)
  return {id:old.id,code:old.reference,direction:o.accountType==='RECEIVABLE'?'SALES':'PURCHASE',currencyCode:o.currencyCode,minorUnits:o.currencyMinorUnits,amountMinor:old.amountMinor.toString(),costMinor:old.costMinor.toString(),quantityScaled:old.quantityScaled.toString(),openingAfterMinor:old.openingAfterMinor.toString(),postedAt:old.postedAt.toISOString(),journalId:old.journalId}
 }
 const now=new Date(),p=await preparePaperReturn(tx,actor,scope,q,now)
 if(p.preview.fingerprint!==q.fingerprint)return fail()
 const {opening,account,qty,amount,cost,identity,sales,control,inventory,revenue,cogs}=p
 const period=await preparePartyOpeningPeriod(tx,actor,scope,opening.currencyCode,now),id=randomUUID(),journalId=randomUUID(),movementId=randomUUID(),entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const e=p.existing??await tx.legacyTradeEvidence.create({data:{...p.data,evidenceHash:p.sourceHash}})
 const date=now.toISOString(),delta=sales?qty:-qty,scale=q.source.quantityScale,movementType=sales?'SALES_RETURN_RECEIPT' as const:'PURCHASE_RETURN_ISSUE' as const
 const draft:StockMovementDraft={...identity,serialNumberId:null,movementType,sourceType:'OTHER',sourceEventId:id,sourceDocumentId:id,sourceLineKey:'PAPER',movementIndex:0,sourceAggregateVersion:1,quantityDeltaScaled:delta.toString(),quantityScale:scale,baseQuantityDeltaScaled:delta.toString(),baseQuantityScale:scale,conversionNumerator:'1',conversionDenominator:'1',occurredAt:date,effectiveAt:date}
 const {movement}=await appendStockLedgerMovement(tx,draft,{...identity,id:movementId,serialNumberId:null,movementType,sourceType:'OTHER',sourceEventId:id,sourceDocumentId:id,sourceLineKey:'PAPER',movementIndex:0,sourceAggregateVersion:1,sourceDocumentNumber:q.reference,quantityDeltaScaled:delta,quantityScale:scale,baseQuantityDeltaScaled:delta,baseQuantityScale:scale,conversionNumerator:1n,conversionDenominator:1n,totalCostMinor:cost,costCurrencyCode:opening.currencyCode,valuationMethodSnapshot:'WEIGHTED_AVERAGE',occurredAt:now,effectiveAt:now,postedAt:now,actorUserId:actor.userId,originDeviceId:actor.deviceId,originBranchId:scope.branchId})
 const lines=[{key:'PARTY',ledger:control,party:account.id,dr:sales?0n:amount,cr:sales?amount:0n},{key:'INVENTORY',ledger:inventory,party:null,dr:sales?cost:0n,cr:sales?0n:cost},...(sales?[{key:'REVENUE',ledger:revenue!,party:null,dr:amount,cr:0n},{key:'COGS',ledger:cogs!,party:null,dr:0n,cr:cost}]:[])]
 const total=lines.reduce((a,l)=>a+l.dr,0n)
 if(total!==lines.reduce((a,l)=>a+l.cr,0n)||total>MAX)return fail()
 const fields={createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
 await tx.journalEntry.create({data:{...scope,...fields,id:journalId,accountingPeriodId:period.id,baseCurrencyCode:opening.currencyCode,entryCode:'PTR-'+id,type:'AUTOMATIC',status:'POSTED',sourceType:'OTHER',sourceDocumentId:id,sourceDocumentNumber:q.reference,sourceAggregateVersion:1,description:q.description,accountingDate:now,documentDate:now,effectiveAt:now,baseDebitMinor:total,baseCreditMinor:total,lineCount:lines.length,postedLineCount:lines.length,isSystemGenerated:true,requiresApproval:true,approvedAt:now,approvedById:actor.userId,approvalReference:PAPER_RETURN_MARKER+':'+requestHash,calculationHash:requestHash,idempotencyKey:'paper-return:'+id,postedAt:now,postedById:actor.userId}})
 for(const [i,l]of lines.entries()){
  await tx.journalLine.create({data:{...entity,journalEntryId:journalId,ledgerAccountId:l.ledger.id,partyAccountId:l.party,currencyCode:opening.currencyCode,lineKey:l.key,lineNumber:i+1,source:'SYSTEM',debitMinor:l.dr,creditMinor:l.cr,baseDebitMinor:l.dr,baseCreditMinor:l.cr,accountCodeSnapshot:l.ledger.code,accountNameSnapshot:l.ledger.name,accountTypeSnapshot:l.ledger.type,normalBalanceSnapshot:l.ledger.normalBalance,partyAccountCodeSnapshot:l.party?account.accountCode:null,sourceDocumentType:PAPER_RETURN_MARKER,sourceDocumentId:id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})
  if((await tx.ledgerAccount.updateMany({where:{...entity,id:l.ledger.id,version:l.ledger.version,status:'ACTIVE'},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 }
 if((await tx.accountingPeriod.updateMany({where:{...entity,id:period.id,version:period.version,status:'OPEN'},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalPostedAt:now,lastJournalEntryId:journalId,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 if((await tx.partyAccount.updateMany({where:{...entity,id:account.id,version:account.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
 const journal=await tx.journalEntry.findFirst({where:{...scope,id:journalId},include:{lines:true}});if(!journal)return fail()
 const record={id,evidenceId:e.id,operationId:q.operationId,reference:q.reference,description:q.description,quantityScaled:qty,amountMinor:amount,costMinor:cost,openingBeforeMinor:p.target.outstanding,openingAfterMinor:p.target.outstanding-amount,journalId,movementId,requestHash,actorId:actor.userId,deviceId:actor.deviceId,postedAt:now}
 const postingHash=paperPostingHash(record,e,journal,movement)
 await tx.journalEntry.update({where:{id:journalId},data:{postingHash}})
 const r=await tx.legacyTradeReturn.create({data:{...record,postingHash}})
 await appendPaymentWorkflowAudit(tx,actor,{...scope,resourceType:'JOURNAL_ENTRY',resourceId:journalId,actionCode:'PAPER_TRADE_RETURN_POST',beforeVersion:null,beforeStatus:null,afterVersion:1,afterStatus:'POSTED',fields:['status','amountMinor'],postingFingerprint:postingHash})
 await verifyPaperReturn(tx,r,e,opening)
 const after=await readAllocationTarget(tx,scope,account,'OPENING',opening.id)
 const balanceAfter=(await readSettlementAccount(tx,scope,account.id)).view.balanceMinor
 if(after.outstanding!==p.target.outstanding-amount||BigInt(balanceAfter)!==BigInt(p.view.balanceMinor)-amount)return fail()
 return {id,code:q.reference,direction:p.preview.direction,currencyCode:opening.currencyCode,minorUnits:opening.currencyMinorUnits,amountMinor:amount.toString(),costMinor:cost.toString(),quantityScaled:qty.toString(),openingAfterMinor:after.outstanding.toString(),postedAt:date,journalId}
}
