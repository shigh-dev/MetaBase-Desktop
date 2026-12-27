import { journalSalesFx, convertSalesMinor, ratio, salesFxFields, salesFxProof, ledgerSupportsCurrency, SALES_CARRY_SOURCE } from '../sales/sales.exchange-rate.service'
import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales-returns/sales-returns.posting.ts
import { appendStockLedgerMovement } from '../inventory/inventory.stock-ledger.service'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeSalesReturn, SALES_RETURNS_PERMISSIONS } from './sales-returns.access'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { balanceIdentityWhere } from '../inventory/inventory.balances.projection'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { authorize, requireScope, loadInvoice } from '../sales/sales.settlement.service'
import type { SalesActor } from '../sales/sales.permission-definitions'
import type { SalesSettlementScope } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { verifyPostedSalesJournal } from '../sales/sales.invoices.posting'
import { accountingFailure } from '../accounting/accounting.access'
import { inspectJournalIntegrityTotals } from '../accounting/accounting.journals.integrity.logic'
import { inspectSalesReturnHistory,salesReturnPriorQuantities } from './sales-returns.history'
import { planSalesReturnCredit } from './sales-returns.credit-plan'
import { allocateReturnCost, isSalesReturnCreditScope } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'
import type { SalesReturnCreditScope, SalesReturnCreditPreview } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'
import { isSalesReturnPostingRequest } from '../../../shared/contracts/sales/sales-returns/sales-return-posting'
import type { SalesReturnPostingRequest, SalesReturnPostingResult } from '../../../shared/contracts/sales/sales-returns/sales-return-posting'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'

type Tx = Prisma.TransactionClient
type ReturnDoc = Prisma.SalesReturnGetPayload<{include:{lines:true}}>
type Invoice = Prisma.SalesInvoiceGetPayload<{include:{lines:true;currencyTotals:true}}>
type Journal = Prisma.JournalEntryGetPayload<{include:{lines:true}}>
const fail = (): never => { throw new RpcFault('CONFLICT') }
const hash = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const MAX_VERSION = 2147483647
const ACTION = 'SALES_RETURN_LOCAL_CREDIT_POST'
const sorted = (doc: ReturnDoc) => [...doc.lines].sort((a,b)=>a.id.localeCompare(b.id))
function lineProof(doc: ReturnDoc) {
  return sorted(doc).map(l=>[l.id,l.originalSalesInvoiceLineId,l.lineKey,l.productId,l.productVariantId,l.warehouseId,l.unitId,l.currencyCode,l.returnedQuantityScaled.toString(),l.returnedBaseQuantityScaled.toString(),l.quantityScale,l.baseQuantityScale,l.conversionNumerator.toString(),l.conversionDenominator.toString(),l.lineTotalMinor.toString(),l.condition,l.disposition,l.qualityInspectionPassed,l.qualityInspectionReference,l.inspectedAt?.toISOString(),l.acceptedQuantityScaled.toString(),l.acceptedBaseQuantityScaled.toString(),l.restockQuantityScaled.toString(),l.restockBaseQuantityScaled.toString()])
}
async function authorizePosting(context: RpcContext, q: SalesReturnCreditScope): Promise<SalesActor> {
  const actor = await authorize(context,q)
  const scope = {scope:'BRANCH' as const,legalEntityId:q.legalEntityId,branchId:q.branchId}
  const others = await Promise.all([authorizeSalesReturn(context,q,true),authorizeFeatureOperation(context,SALES_RETURNS_PERMISSIONS.APPROVE,scope),authorizeFeatureOperation(context,SALES_RETURNS_PERMISSIONS.STOCK,scope),authorizeInventoryOperation(context,INVENTORY_PERMISSIONS.MOVEMENTS_POST,q.legalEntityId,q.branchId)])
  if (others.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.membershipId!==actor.membershipId||a.deviceId!==actor.deviceId||a.sessionId!==actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  return actor
}

async function sourceRows(tx:Tx, actor:SalesActor, doc:ReturnDoc, invoice:Invoice) {
  if (!invoice.deliveryNoteId || invoice.id!==doc.originalSalesInvoiceId || invoice.customerPartyId!==doc.customerPartyId || !await verifyPostedSalesJournal(tx,actor,invoice)) return fail()
  const scope={tenantId:actor.tenantId,legalEntityId:doc.legalEntityId,branchId:doc.branchId}
  const journal=await tx.journalEntry.findFirst({where:{...scope,salesInvoiceId:invoice.id,sourceType:'SALES_INVOICE',status:'POSTED'},include:{lines:true}})
  const noteIds=[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
  const deliveries=await tx.deliveryNote.findMany({where:{...scope,id:{in:noteIds},salesOrderId:invoice.salesOrderId,status:'POSTED'},include:{lines:true}})
  const deliveryLines=deliveries.flatMap(note=>note.lines)
  if(!journal||!noteIds.includes(invoice.deliveryNoteId)||deliveries.length!==noteIds.length||deliveries.some(note=>!note.postedAt||!note.postedById)||!journal.postingHash||journal.reversedAt||journal.lines.length!==4||doc.lines.length!==doc.expectedLineCount||doc.lines.length<1||doc.lines.length>100||doc.returnDate>new Date()) return fail()
  const moves=await tx.stockMovement.findMany({where:{...scope,sourceType:'DELIVERY_NOTE',sourceDocumentId:{in:noteIds},movementType:'SALES_ISSUE'},take:101})
  if(moves.length!==deliveryLines.length||moves.length>100) return fail()
  const {quantities,history}=await salesReturnPriorQuantities(tx,{...scope,originalSalesInvoiceId:invoice.id},doc)
  const ids=new Set<string>()
  const originalById=new Map(invoice.lines.map(line=>[line.id,line]))
  const deliveredById=new Map(deliveryLines.map(line=>[line.id,line]))
  const movementById=new Map(moves.map(move=>[move.id,move]))
  const rows=sorted(doc).map(line=>{
    const original=line.originalSalesInvoiceLineId ? originalById.get(line.originalSalesInvoiceLineId) : undefined
    const delivered=original?.deliveryNoteLineId ? deliveredById.get(original.deliveryNoteLineId) : undefined
    const move=delivered?.sourceStockMovementId ? movementById.get(delivered.sourceStockMovementId) : undefined
    if(!original||!delivered||!move||delivered.deliveryNoteId!==original.deliveryNoteId||delivered.warehouseId!==original.warehouseId||move.sourceDocumentId!==delivered.deliveryNoteId||move.warehouseId!==original.warehouseId||ids.has(original.id)||line.originalSalesInvoiceId!==invoice.id||!line.warehouseId||line.warehouseId!==original.warehouseId||line.productId!==original.productId||line.productVariantId!==original.productVariantId||line.unitId!==original.unitId||line.unitOwnerKey!==original.unitOwnerKey||line.currencyCode!==original.currencyCode||line.quantityScale!==original.quantityScale||line.baseQuantityScale!==original.baseQuantityScale||line.conversionNumerator!==1n||line.conversionDenominator!==1n||original.conversionNumerator!==1n||original.conversionDenominator!==1n||!line.isStockItem||original.requiresLotTracking||original.requiresSerialTracking||original.requiresExpiryCheck||line.requiresLotVerification||line.requiresSerialVerification||line.lotNumberSnapshot||line.serialNumberSnapshot||line.expiryDateSnapshot||line.returnedQuantityScaled<=0n||line.returnedQuantityScaled>original.invoicedQuantityScaled||line.returnedBaseQuantityScaled!==line.returnedQuantityScaled||line.quantityScale!==line.baseQuantityScale||line.discountMinor!==0n||line.taxMinor!==0n||original.taxMinor!==0n||original.discountMinor!==0n||line.lineTotalMinor<=0n||line.grossAmountMinor!==line.lineTotalMinor||line.taxableAmountMinor!==line.lineTotalMinor||original.lineTotalMinor*line.returnedQuantityScaled!==line.lineTotalMinor*original.invoicedQuantityScaled||line.condition!=='GOOD'||line.disposition!=='RESTOCK'||line.qualityInspectionPassed!==true||!line.inspectedAt||!line.qualityInspectionReference||line.acceptedQuantityScaled!==line.returnedQuantityScaled||line.acceptedBaseQuantityScaled!==line.returnedBaseQuantityScaled||line.restockQuantityScaled!==line.returnedQuantityScaled||line.restockBaseQuantityScaled!==line.returnedBaseQuantityScaled||line.rejectedQuantityScaled!==0n||line.quarantineQuantityScaled!==0n||line.quarantineBaseQuantityScaled!==0n||line.scrapQuantityScaled!==0n||line.scrapBaseQuantityScaled!==0n||move.eventId!==delivered.sourceStockMovementEventId||move.totalCostMinor===null||move.costCurrencyCode!==journal.baseCurrencyCode||move.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||move.quantityDeltaScaled!==-original.invoicedQuantityScaled||move.baseQuantityDeltaScaled!==-original.invoicedBaseQuantityScaled||move.quantityScale!==original.quantityScale||move.baseQuantityScale!==original.baseQuantityScale||move.reversesMovementId||move.storageLocationId||move.storageBinId||move.lotId||move.serialNumberId) return fail()
    ids.add(original.id)
    return {line,warehouseId:line.warehouseId,move,cost:allocateReturnCost(move.totalCostMinor,original.invoicedQuantityScaled,quantities.get(original.id)??0n,line.returnedQuantityScaled)}
  })
  if(await tx.stockMovement.count({where:{tenantId:actor.tenantId,reversesMovementId:{in:rows.map(r=>r.move.id)}}})) return fail()
  const credit=rows.reduce((s,r)=>s+r.line.lineTotalMinor,0n),cost=rows.reduce((s,r)=>s+r.cost,0n)
  const receivable=journal.lines.find(l=>l.lineKey==='RECEIVABLE')
  const fx=receivable?journalSalesFx(receivable,journal.baseCurrencyCode):null
  if(!receivable||!fx||credit<=0n||cost<=0n)return fail()
  const prior=history.posted.filter(p=>p.id!==doc.id&&(doc.status!=='POSTED'||p.postedAt!<doc.postedAt!))
  const accumulated=prior.length?(await tx.salesReturnLine.aggregate({where:{...scope,salesReturnId:{in:prior.map(p=>p.id)},status:'POSTED'},_sum:{lineTotalMinor:true}}))._sum.lineTotalMinor??0n:0n
  const baseCredit=convertSalesMinor(accumulated+credit,fx)-convertSalesMinor(accumulated,fx)
  if(baseCredit<=0n||baseCredit+cost>MAX||accumulated+credit>receivable.debitMinor)return fail()
  const carry=fx.reference?{...fx,...ratio(baseCredit,credit)}:fx
  const entries=[['REVENUE',baseCredit,0n],['RECEIVABLE',0n,credit],['INVENTORY',cost,0n],['COST_OF_GOODS_SOLD',0n,cost]] as const
  const accounting=entries.map(([key,debit,credit])=>{
    const original=journal.lines.find(l=>l.lineKey===key)
    if(!original||original.debitMinor<credit||original.creditMinor<debit||(key==='RECEIVABLE'?!original.partyAccountId:original.partyAccountId!==null)) return fail()
    return {key,original,debit,credit,currencyCode:original.currencyCode,baseDebit:debit,baseCredit:key==='RECEIVABLE'?baseCredit:credit}
  })
  return {scope,journal,rows,credit,baseCredit,cost,accounting,carry,currencyCode:receivable.currencyCode}
}

type Source = Awaited<ReturnType<typeof sourceRows>>
function movementProof(m: {id:string;eventId:string;sourceLineKey:string;warehouseId:string;productId:string;productVariantId:string;unitId:string;quantityDeltaScaled:bigint;quantityScale:number;baseQuantityDeltaScaled:bigint;baseQuantityScale:number;totalCostMinor:bigint|null;costCurrencyCode:string|null;valuationMethodSnapshot:string|null;postedAt:Date}) {
  return [m.id,m.eventId,m.sourceLineKey,m.warehouseId,m.productId,m.productVariantId,m.unitId,m.quantityDeltaScaled.toString(),m.quantityScale,m.baseQuantityDeltaScaled.toString(),m.baseQuantityScale,m.totalCostMinor?.toString(),m.costCurrencyCode,m.valuationMethodSnapshot,m.postedAt.toISOString()]
}
function postingHash(doc:ReturnDoc,source:Source,j:Journal,moves:readonly ReturnType<typeof movementProof>[]):string {
  return hash(['sales-return-credit-v1',doc.id,doc.version,doc.originalSalesInvoiceId,doc.customerPartyId,doc.returnCode,doc.sourceEventId,lineProof(doc),source.journal.id,source.journal.postingHash,j.id,j.entryCode,j.accountingPeriodId,j.baseCurrencyCode,j.sourceAggregateVersion,j.calculationHash,j.approvalReference,j.postedById,j.postedAt?.toISOString(),j.accountingDate.toISOString(),j.baseDebitMinor.toString(),j.baseCreditMinor.toString(),[...j.lines].sort((a,b)=>a.lineNumber-b.lineNumber).map(l=>[l.id,l.lineKey,l.lineNumber,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.source,l.sourceDocumentType,l.sourceDocumentId,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),...(l.currencyCode!==j.baseCurrencyCode?salesFxProof(l):[])]),moves])
}
async function verifyPostedReturn(tx:Tx,actor:SalesActor,doc:ReturnDoc,invoice:Invoice) {
  if(doc.tenantId!==actor.tenantId||doc.status!=='POSTED'||!doc.postedAt||!doc.approvedAt||!doc.postedById||doc.postedById!==doc.approvedById||doc.requestedById!==doc.postedById||doc.approvedAt.getTime()!==doc.postedAt.getTime()||doc.accountingDate?.getTime()!==doc.postedAt.getTime()||doc.postedLineCount!==doc.lines.length||doc.voidedAt||doc.cancelledAt||doc.lines.some(l=>l.status!=='POSTED'||!l.postedAt||l.reversedAt)) return fail()
  const source=await sourceRows(tx,actor,doc,invoice)
  const {scope}=source
  const [journals,moves,audits]=await Promise.all([
    tx.journalEntry.findMany({where:{...scope,OR:[{salesReturnId:doc.id},{sourceType:'SALES_RETURN',sourceDocumentId:doc.id}]},include:{lines:true},take:2}),
    tx.stockMovement.findMany({where:{...scope,OR:[{salesReturnId:doc.id},{sourceType:'SALES_RETURN',sourceDocumentId:doc.id}]},take:101}),
    tx.auditEvent.findMany({where:{...scope,resourceType:'SALES_RETURN',resourceId:doc.id,actionCode:ACTION,outcome:'SUCCESS'},take:2})])
  const j=journals[0],event=audits[0]
  if(journals.length!==1||!j||j.status!=='POSTED'||j.sourceType!=='SALES_RETURN'||j.salesReturnId!==doc.id||j.salesInvoiceId!==null||j.sourceDocumentId!==doc.id||j.sourceDocumentNumber!==doc.returnCode||j.sourceAggregateVersion!==doc.version||j.baseCurrencyCode!==source.journal.baseCurrencyCode||j.lineCount!==4||j.postedLineCount!==4||j.lines.length!==4||j.baseDebitMinor!==source.baseCredit+source.cost||j.baseCreditMinor!==j.baseDebitMinor||j.reversedAt||j.reversedById||j.reversesJournalEntryId||j.postedById!==doc.postedById||j.approvalReference!==doc.approvalReference||j.approvalReference!==`LOCAL_OWNER_RETURN:${j.calculationHash}`||j.idempotencyKey!==`sales-return-credit:${doc.id}`||!inspectJournalIntegrityTotals(j).balanced||moves.length!==source.rows.length||audits.length!==1||!event||!isInventoryRecord(event.afterSnapshot)||event.resourceVersionAfter!==doc.version||event.actorUserId!==doc.postedById||event.afterStateHash!==hash(event.afterSnapshot)||event.afterSnapshot.status!=='POSTED'||event.afterSnapshot.version!==doc.version||event.afterSnapshot.refundPerformed!==false||event.isFinancialEvent!==true||event.afterSnapshot.journalId!==j.id||event.afterSnapshot.postingHash!==j.postingHash||event.afterSnapshot.creditMinor!==source.credit.toString()||event.afterSnapshot.costMinor!==source.cost.toString()) return fail()
  if(!source.accounting.every((r,i)=>{const l=j.lines.find(l=>l.lineNumber===i+1);return !!l&&l.lineKey===r.key&&l.ledgerAccountId===r.original.ledgerAccountId&&l.partyAccountId===r.original.partyAccountId&&l.source==='SYSTEM'&&l.sourceDocumentType==='SALES_RETURN'&&l.sourceDocumentId===doc.id&&l.debitMinor===r.debit&&l.creditMinor===r.credit&&l.currencyCode===r.currencyCode&&l.baseDebitMinor===r.baseDebit&&l.baseCreditMinor===r.baseCredit&&(r.key!=='RECEIVABLE'||!source.carry.reference||l.fxRateReference===source.carry.reference&&l.fxRateNumerator===source.carry.numerator&&l.fxRateDenominator===source.carry.denominator)})) return fail()
  const movementByLine=new Map(moves.map(move=>[move.sourceLineKey,move]))
  if(movementByLine.size!==moves.length) return fail()
  const matched=source.rows.map(({line,warehouseId,cost})=>{
    const m=movementByLine.get(line.lineKey)
    if(!m||m.salesReturnId!==doc.id||m.sourceType!=='SALES_RETURN'||m.sourceDocumentId!==doc.id||m.sourceEventId!==doc.id||m.movementType!=='SALES_RETURN_RECEIPT'||m.sourceAggregateVersion!==doc.version||m.warehouseId!==warehouseId||m.productId!==line.productId||m.productVariantId!==line.productVariantId||m.unitId!==line.unitId||m.quantityDeltaScaled!==line.returnedQuantityScaled||m.baseQuantityDeltaScaled!==line.returnedBaseQuantityScaled||m.quantityScale!==line.quantityScale||m.baseQuantityScale!==line.baseQuantityScale||m.conversionNumerator!==1n||m.conversionDenominator!==1n||m.totalCostMinor!==cost||m.costCurrencyCode!==j.baseCurrencyCode||m.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||m.storageLocationId||m.storageBinId||m.lotId||m.serialNumberId||m.reversesMovementId) return fail()
    return m
  })
  if(new Set(matched.map(m=>m.id)).size!==matched.length||await tx.stockMovement.count({where:{tenantId:actor.tenantId,reversesMovementId:{in:matched.map(m=>m.id)}}})||await tx.refund.count({where:{...scope,salesReturnId:doc.id}})||await tx.journalEntry.count({where:{tenantId:actor.tenantId,legalEntityId:doc.legalEntityId,reversesJournalEntryId:j.id}})||j.postingHash!==postingHash(doc,source,j,matched.map(movementProof))) return fail()
  return {source,j,matched}
}

export async function readVerifiedSalesReturnCredits(tx:Tx,actor:SalesActor,q:SalesSettlementScope):Promise<bigint>{
  const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
  const history=await inspectSalesReturnHistory(tx,{...scope,originalSalesInvoiceId:q.invoiceId})
  if(!history.posted.length)return 0n
  const invoice=await tx.salesInvoice.findFirst({where:{...scope,id:q.invoiceId,status:'POSTED'},include:{lines:true,currencyTotals:true}})
  if(!invoice)return fail()
  let credit=0n
  for(const row of history.posted){
   const doc=await tx.salesReturn.findFirst({where:{...scope,id:row.id,status:'POSTED'},include:{lines:true}})
   if(!doc)return fail()
   credit+=(await verifyPostedReturn(tx,actor,doc,invoice)).source.credit
   if(credit>MAX)return fail()
  }
  return credit
}

export async function verifySalesReturnMovementCost(tx:Tx,actor:SalesActor,scope:SalesReturnCreditScope,movementId:string,currencyCode:string):Promise<bigint>{
  const where={tenantId:actor.tenantId,legalEntityId:scope.legalEntityId,branchId:scope.branchId}
  const doc=await tx.salesReturn.findFirst({where:{...where,id:scope.salesReturnId,status:'POSTED'},include:{lines:true}})
  if(!doc)return fail()
  const invoice=await tx.salesInvoice.findFirst({where:{...where,id:doc.originalSalesInvoiceId,status:'POSTED'},include:{lines:true,currencyTotals:true}})
  if(!invoice)return fail()
  const proof=await verifyPostedReturn(tx,actor,doc,invoice)
  const move=proof.matched.find(m=>m.id===movementId)
  if(!move||move.totalCostMinor===null||move.totalCostMinor<0n||move.costCurrencyCode!==currencyCode)return fail()
  return move.totalCostMinor
}

async function prepare(tx:Tx,actor:SalesActor,q:SalesReturnCreditScope,now:Date){
  const preview=await planSalesReturnCredit(tx,actor,q)
  const blockers=preview.blockers.filter(b=>b!=='RETURN_FINANCIAL_POSTING_NOT_ENABLED')
  if(blockers.length)return {ready:false as const,preview:{...preview,blockers,canPost:false,fingerprint:null}}
  const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
  const doc=await tx.salesReturn.findFirst({where:{...scope,id:q.salesReturnId,status:'DRAFT'},include:{lines:true}})
  if(!doc||doc.version!==preview.version||doc.version>=MAX_VERSION||doc.lines.some(l=>l.status!=='DRAFT'||l.version>=MAX_VERSION||l.postedAt||l.approvedAt||l.reversedAt))return fail()
  const invoiceScope={legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:doc.originalSalesInvoiceId}
  const state=await loadInvoice(tx,actor,invoiceScope,readVerifiedSalesReturnCredits)
  const source=await sourceRows(tx,actor,doc,state.invoice)
  if(source.credit.toString()!==preview.creditMinor||source.cost.toString()!==preview.costMinor)return fail()
  const entity={tenantId:actor.tenantId,legalEntityId:q.legalEntityId}
  const [periods,accounts]=await Promise.all([
    tx.accountingPeriod.findMany({where:{...entity,status:'OPEN',startsAt:{lte:now},endsAt:{gt:now}},take:2}),
    tx.ledgerAccount.findMany({where:{...entity,id:{in:source.accounting.map(r=>r.original.ledgerAccountId)}}})])
  const period=periods[0]
  const blocked=(reason:string)=>({ready:false as const,preview:{...preview,canPost:false,fingerprint:null,blockers:[reason]}})
  const remainingNative=state.total-state.paid-state.credited+state.refunded-source.credit
  const remainingBase=state.bookOutstanding-source.baseCredit
  if((remainingNative===0n)!==(remainingBase===0n)||remainingNative>0n&&remainingBase<=0n||remainingNative<0n&&remainingBase>=0n)return blocked('CUSTOMER_CREDIT_ACCOUNT_REVIEW_REQUIRED')
  if(periods.length!==1||!period||period.type!=='REGULAR'||!period.allowAutomaticPosting||period.baseCurrencyCode!==source.journal.baseCurrencyCode||!period.openedAt||!period.openedById||period.openedAt>now||period.version>=MAX_VERSION||period.postedEntryCount<0n||period.expectedEntryCount<period.postedEntryCount||period.expectedEntryCount>=MAX||!await tx.fiscalYear.findFirst({where:{...entity,id:period.fiscalYearId,status:'OPEN',startsAt:{lte:period.startsAt},endsAt:{gte:period.endsAt}},select:{id:true}}))return blocked('PERIOD_NOT_READY')
  if(accounts.length!==4||!source.accounting.every(r=>{const a=accounts.find(a=>a.id===r.original.ledgerAccountId);return !!a&&a.status==='ACTIVE'&&!a.archivedAt&&a.isPostable&&a.allowAutomaticPosting&&a.version<MAX_VERSION&&!a.isCashAccount&&!a.isBankAccount&&!a.isTaxAccount&&!a.requiresBankReconciliation&&a.type===r.original.accountTypeSnapshot&&a.normalBalance===r.original.normalBalanceSnapshot&&a.requiresPartyAccount===(r.key==='RECEIVABLE')&&ledgerSupportsCurrency(a,r.currencyCode,source.journal.baseCurrencyCode)}))return blocked('RETURN_ACCOUNTS_NOT_READY')
  const {readPartyFinancialAccounts}=await import('../parties/parties.financial-account.service')
  const balance=(await readPartyFinancialAccounts(tx,scope,[state.customerId])).get(state.customerId)?.find(a=>a.id===state.account.id)
  if(!balance)return fail()
  if(BigInt(balance.balanceMinor)-source.credit<0n&&!accounts.find(a=>a.id===state.account.ledgerAccountId)?.allowNegativeBalance)return blocked('CUSTOMER_CREDIT_ACCOUNT_REVIEW_REQUIRED')
  const history=await inspectSalesReturnHistory(tx,{...scope,originalSalesInvoiceId:doc.originalSalesInvoiceId})
  if(history.pending?.id!==doc.id||history.posted.some(p=>p.postedAt!>=now))return blocked('RETURN_HISTORY_NOT_READY')
  const balances:unknown[]=[],dimensions=new Set<string>()
  for(const {line,warehouseId} of source.rows){
    const dimension={...scope,warehouseId,storageLocationId:null,storageBinId:null,productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId,lotId:null}
    const identityKey=JSON.stringify(dimension)
    if(dimensions.has(identityKey))return blocked('RETURN_STOCK_NOT_READY')
    dimensions.add(identityKey)
    const [warehouse,product,variant,unit,balance]=await Promise.all([
      tx.warehouse.findFirst({where:{...scope,id:warehouseId,status:'ACTIVE',archivedAt:null,allowReceiving:true,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false},select:{id:true}}),
      tx.product.findFirst({where:{tenantId:actor.tenantId,id:line.productId,status:'ACTIVE',trackInventory:true,trackLots:false,trackSerialNumbers:false,requiresExpiryDate:false,baseUnitId:line.unitId},select:{id:true}}),
      tx.productVariant.findFirst({where:{tenantId:actor.tenantId,id:line.productVariantId,productId:line.productId,status:'ACTIVE'},select:{id:true}}),
      tx.unit.findFirst({where:{id:line.unitId,ownerKey:line.unitOwnerKey,status:'ACTIVE'},select:{id:true}}),
      tx.stockBalance.findFirst({where:balanceIdentityWhere(dimension)})])
    if(!warehouse||!product||!variant||!unit||!balance||balance.status!=='CURRENT'||balance.sourceLedgerHash||balance.inventoryValueMinor!==null||balance.valuationCurrencyCode!==null||balance.valuationMethodSnapshot!==null)return blocked('RETURN_STOCK_NOT_READY')
    if(await tx.stockMovement.findFirst({where:{...scope,id:balance.lastMovementId??'',postedAt:{gte:now}},select:{id:true}}))return blocked('RETURN_STOCK_NOT_READY')
    balances.push([balance.id,balance.projectionVersion,balance.sourceMovementCount.toString(),balance.lastMovementId])
  }
  const fingerprint=hash(['return-plan-v1',doc.id,doc.version,lineProof(doc),source.journal.postingHash,source.credit.toString(),source.cost.toString(),state.paid.toString(),state.credited.toString(),history.posted.map(p=>p.id),state.account.id,state.account.version,period.id,period.version,accounts.map(a=>[a.id,a.version]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),balances])
  return {ready:true as const,preview:{...preview,canPost:true,fingerprint,blockers:[]},doc,source,state,period,accounts,entity}
}

async function audit(tx:Tx,actor:SalesActor,doc:ReturnDoc,journalId:string,postingHashValue:string,credit:bigint,cost:bigint){
  const chainKey=`sales-returns.local-credit.v1:desktop:${actor.deviceId}`,eventId=randomUUID(),occurredAt=new Date(),originNodeKey=`desktop:${actor.deviceId}`
  const previous=await tx.auditEvent.findFirst({where:{tenantId:actor.tenantId,chainKey},select:{chainSequence:true,eventHash:true},orderBy:{chainSequence:'desc'}})
  const chainSequence=(previous?.chainSequence??0n)+1n
  if(chainSequence>MAX)return fail()
  const beforeSnapshot={status:'DRAFT',version:doc.version-1},afterSnapshot={status:'POSTED',version:doc.version,journalId,postingHash:postingHashValue,creditMinor:credit.toString(),costMinor:cost.toString(),refundPerformed:false},changedFieldsSnapshot={names:['status','version','stockMovements','journalEntry']}
  const previousEventHash=previous?.eventHash??null
  await tx.auditEvent.create({data:{eventId,tenantId:actor.tenantId,legalEntityId:doc.legalEntityId,branchId:doc.branchId,actorUserId:actor.userId,actorMembershipId:actor.membershipId,actorDeviceId:actor.deviceId,actorKind:'USER',category:'BUSINESS_OPERATION',outcome:'SUCCESS',origin:'DESKTOP',actionCode:ACTION,resourceType:'SALES_RETURN',resourceId:doc.id,resourceLegalEntityId:doc.legalEntityId,resourceBranchId:doc.branchId,resourceVersionBefore:doc.version-1,resourceVersionAfter:doc.version,beforeSnapshot,afterSnapshot,changedFieldsSnapshot,hasFieldChanges:true,beforeStateHash:hash(beforeSnapshot),afterStateHash:hash(afterSnapshot),changeSetHash:hash(changedFieldsSnapshot),containsPersonalData:false,containsSensitiveData:false,isFinancialEvent:true,sensitivity:'INTERNAL',retentionClass:'BUSINESS',redactionPolicyKey:'sales-returns.local-credit.v1',payloadRedacted:true,payloadOmitted:false,originNodeKey,originDeviceId:actor.deviceId,chainKey,chainSequence,previousEventHash,eventHash:hash([eventId,actor.tenantId,chainKey,chainSequence.toString(),previousEventHash,actor.userId,doc.id,occurredAt.toISOString(),beforeSnapshot,afterSnapshot,changedFieldsSnapshot]),hashAlgorithm:'SHA-256',canonicalizationVersion:1,metadata:{stockPosting:true,financialPosting:true,refundPosting:false},occurredAt}})
}
function result(q:SalesReturnCreditScope,doc:ReturnDoc,proof:Awaited<ReturnType<typeof verifyPostedReturn>>):SalesReturnPostingResult{
  const currency=proof.source.currencyCode
  if(!isCurrencyCode(currency))return fail()
  return {legalEntityId:q.legalEntityId,branchId:q.branchId,salesReturnId:doc.id,version:doc.version,status:'POSTED',journalCode:proof.j.entryCode,creditMinor:proof.source.credit.toString(),costMinor:proof.source.cost.toString(),currencyCode:currency,stockMovementIds:proof.matched.map(m=>m.id),refundPerformed:false}
}
export const salesReturnPostingService={
  async preview(context:RpcContext,q:SalesReturnCreditScope):Promise<SalesReturnCreditPreview>{
    if(!isSalesReturnCreditScope(q))throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizePosting(context,q),db=await connectDatabase()
    try{return await db.$transaction(async tx=>(await prepare(tx,actor,q,new Date())).preview,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000})}catch(e:unknown){return accountingFailure(e)}
  },
  async post(context:RpcContext,q:SalesReturnPostingRequest):Promise<SalesReturnPostingResult>{
    if(!isSalesReturnPostingRequest(q))throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizePosting(context,q),db=await connectDatabase()
    try{return await db.$transaction(async tx=>{
      const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
      const existing=await tx.salesReturn.findFirst({where:{...scope,id:q.salesReturnId},include:{lines:true}})
      if(!existing)return fail()
      await requireScope(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:existing.originalSalesInvoiceId})
      if(existing.status==='POSTED'){
        if(existing.version!==q.version+1||existing.postedById!==actor.userId||existing.approvalReference!==`LOCAL_OWNER_RETURN:${q.fingerprint}`)return fail()
        const invoice=await tx.salesInvoice.findFirst({where:{...scope,id:existing.originalSalesInvoiceId},include:{lines:true,currencyTotals:true}})
        if(!invoice)return fail()
        return result(q,existing,await verifyPostedReturn(tx,actor,existing,invoice))
      }
      const now=new Date(),plan=await prepare(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,salesReturnId:q.salesReturnId},now)
      if(!plan.ready||plan.preview.fingerprint!==q.fingerprint||plan.doc.version!==q.version)return fail()
      const {doc,source,state,period,accounts,entity}=plan
      const approvalReference=`LOCAL_OWNER_RETURN:${q.fingerprint}`
      const changed=await tx.salesReturn.updateMany({where:{...scope,id:doc.id,status:'DRAFT',version:doc.version,postedAt:null,postedLineCount:0},data:{status:'POSTED',requestedById:actor.userId,approvedById:actor.userId,approvedAt:now,approvalReference,postedById:actor.userId,postedAt:now,accountingDate:now,postedLineCount:doc.lines.length,updatedById:actor.userId,version:{increment:1},taxSummarySnapshot:{calculationStatus:'FINALIZED_ZERO_TAX',finalTaxDetermined:true,requiresIndependentReview:false},currencyTotalsSnapshot:[{currencyCode:plan.preview.currencyCode,grossAmountMinor:source.credit.toString(),discountMinor:'0',taxableAmountMinor:source.credit.toString(),taxAmountMinor:'0',totalAmountMinor:source.credit.toString(),isFinalized:true}],refundSummarySnapshot:{settlementStatus:'CREDIT_POSTED',refundPostingEnabled:false,creditMinor:source.credit.toString(),refundPerformed:false}}})
      if(changed.count!==1)return fail()
      for(const {line,warehouseId,cost} of source.rows){
        const draft:StockMovementDraft={...scope,warehouseId,storageLocationId:null,storageBinId:null,productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId,lotId:null,serialNumberId:null,movementType:'SALES_RETURN_RECEIPT',sourceType:'SALES_RETURN',sourceEventId:doc.id,sourceDocumentId:doc.id,sourceLineKey:line.lineKey,movementIndex:0,sourceAggregateVersion:doc.version+1,quantityDeltaScaled:line.returnedQuantityScaled.toString(),quantityScale:line.quantityScale,baseQuantityDeltaScaled:line.returnedBaseQuantityScaled.toString(),baseQuantityScale:line.baseQuantityScale,conversionNumerator:'1',conversionDenominator:'1',occurredAt:now.toISOString(),effectiveAt:now.toISOString()}
        await appendStockLedgerMovement(tx, draft, {...scope,warehouseId,storageLocationId:null,storageBinId:null,productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId,lotId:null,serialNumberId:null,movementType:'SALES_RETURN_RECEIPT',sourceType:'SALES_RETURN',sourceEventId:doc.id,sourceDocumentId:doc.id,sourceLineKey:line.lineKey,movementIndex:0,sourceAggregateVersion:doc.version+1,sourceDocumentNumber:doc.returnCode,salesReturnId:doc.id,quantityDeltaScaled:line.returnedQuantityScaled,quantityScale:line.quantityScale,baseQuantityDeltaScaled:line.returnedBaseQuantityScaled,baseQuantityScale:line.baseQuantityScale,conversionNumerator:1n,conversionDenominator:1n,totalCostMinor:cost,costCurrencyCode:source.journal.baseCurrencyCode,valuationMethodSnapshot:'WEIGHTED_AVERAGE',occurredAt:now,effectiveAt:now,postedAt:now,actorUserId:actor.userId,originDeviceId:actor.deviceId,originBranchId:q.branchId})
        if((await tx.salesReturnLine.updateMany({where:{...scope,id:line.id,salesReturnId:doc.id,status:'DRAFT',version:line.version},data:{status:'POSTED',requiresStockMovement:true,approvedAt:now,postedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
      }
      const codes=await tx.$queryRaw<{maximum:string}[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(entryCode,6) AS INTEGER)),0) AS TEXT) AS maximum FROM JournalEntry WHERE tenantId=${entity.tenantId} AND legalEntityId=${entity.legalEntityId} AND entryCode GLOB 'SRTJ-*' AND length(substr(entryCode,6)) BETWEEN 1 AND 12 AND substr(entryCode,6) NOT GLOB '*[^0-9]*'`)
      const maximum=codes[0]?.maximum
      if(typeof maximum!=='string'||!/^\d{1,12}$/.test(maximum)||BigInt(maximum)>=999999999999n)return fail()
      const entryCode=`SRTJ-${(BigInt(maximum)+1n).toString().padStart(6,'0')}`,total=source.baseCredit+source.cost
      const journal=await tx.journalEntry.create({data:{...scope,accountingPeriodId:period.id,baseCurrencyCode:source.journal.baseCurrencyCode,entryCode,type:'AUTOMATIC',status:'POSTED',sourceType:'SALES_RETURN',sourceDocumentId:doc.id,sourceDocumentNumber:doc.returnCode,sourceAggregateVersion:doc.version+1,salesReturnId:doc.id,description:doc.returnCode,accountingDate:now,documentDate:doc.returnDate,effectiveAt:now,baseDebitMinor:total,baseCreditMinor:total,lineCount:4,postedLineCount:4,sourceCurrencyTotalsSnapshot:[{currencyCode:plan.preview.currencyCode,creditMinor:source.credit.toString(),costMinor:source.cost.toString()}],requiresApproval:true,isSystemGenerated:true,calculationHash:q.fingerprint,idempotencyKey:`sales-return-credit:${doc.id}`,approvedById:actor.userId,approvedAt:now,approvalReference,postedById:actor.userId,postedAt:now,createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId},select:{id:true}})
      const lines=await tx.journalLine.createMany({data:source.accounting.map((r,i)=>{const a=accounts.find(a=>a.id===r.original.ledgerAccountId);if(!a)return fail();return {...entity,journalEntryId:journal.id,ledgerAccountId:a.id,partyAccountId:r.original.partyAccountId,currencyCode:r.currencyCode,...(r.key==='RECEIVABLE'?salesFxFields(source.carry,SALES_CARRY_SOURCE):{}),lineKey:r.key,lineNumber:i+1,source:'SYSTEM' as const,debitMinor:r.debit,creditMinor:r.credit,baseDebitMinor:r.baseDebit,baseCreditMinor:r.baseCredit,accountCodeSnapshot:a.code,accountNameSnapshot:a.name,accountTypeSnapshot:a.type,normalBalanceSnapshot:a.normalBalance,partyAccountCodeSnapshot:r.original.partyAccountId?state.account.accountCode:null,sourceDocumentType:'SALES_RETURN',sourceDocumentId:doc.id,isSystemGenerated:true,originDeviceId:actor.deviceId,createdById:actor.userId}})})
      if(lines.count!==4)return fail()
      if((await tx.accountingPeriod.updateMany({where:{...entity,id:period.id,version:period.version,status:'OPEN'},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalEntryId:journal.id,lastJournalPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
      for(const a of accounts)if((await tx.ledgerAccount.updateMany({where:{...entity,id:a.id,version:a.version,status:'ACTIVE',allowAutomaticPosting:true},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
      if((await tx.partyAccount.updateMany({where:{...entity,id:state.account.id,version:state.account.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
      const posted=await tx.salesReturn.findFirst({where:{...scope,id:doc.id},include:{lines:true}}),saved=await tx.journalEntry.findFirst({where:{...scope,id:journal.id},include:{lines:true}}),moves=await tx.stockMovement.findMany({where:{...scope,salesReturnId:doc.id},take:101})
      if(!posted||!saved||moves.length!==source.rows.length)return fail()
      const proofs=source.rows.map(r=>{const m=moves.find(m=>m.sourceLineKey===r.line.lineKey);return m?movementProof(m):fail()})
      const digest=postingHash(posted,source,saved,proofs)
      if((await tx.journalEntry.updateMany({where:{...entity,id:journal.id,status:'POSTED',postingHash:null},data:{postingHash:digest}})).count!==1)return fail()
      await audit(tx,actor,posted,journal.id,digest,source.credit,source.cost)
      return result(q,posted,await verifyPostedReturn(tx,actor,posted,state.invoice))
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000})}catch(e:unknown){return accountingFailure(e)}
  }
}
