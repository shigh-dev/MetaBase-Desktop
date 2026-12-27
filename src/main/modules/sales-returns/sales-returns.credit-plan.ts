// src/main/modules/sales-returns/sales-returns.credit-plan.ts
import { createHash } from 'node:crypto'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { Prisma } from '../../../../generated/prisma/client'
import { authorizeSalesReturn } from './sales-returns.access'
import { authorize, requireScope, loadInvoice } from '../sales/sales.settlement.service'
import type { SalesActor } from '../sales/sales.permission-definitions'
import { allocateReturnCost, calculateReturnCredit, isSalesReturnCreditScope } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'
import type { SalesReturnCreditPreview, SalesReturnCreditScope } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'

import { salesReturnPriorQuantities } from './sales-returns.history'

type Tx=Prisma.TransactionClient
const MAX=9223372036854775807n
const conflict=():never=>{throw new RpcFault('CONFLICT')}
export async function planSalesReturnCredit(tx:Tx,actor:SalesActor,q:SalesReturnCreditScope):Promise<SalesReturnCreditPreview>{
 const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
 const doc=await tx.salesReturn.findFirst({where:{...scope,id:q.salesReturnId},include:{lines:true}})
 if(!doc||doc.status!=='DRAFT'||!doc.customerPartyId||doc.expectedLineCount<1||doc.expectedLineCount!==doc.lines.length||doc.lines.length>100||doc.postedLineCount!==0||doc.postedAt||doc.approvedAt)return conflict()
 const docId=doc.id
 const hash=(value:unknown):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
 const stable=doc.lines.map(line=>({originalSalesInvoiceLineId:line.originalSalesInvoiceLineId,returnedQuantityScaled:line.returnedQuantityScaled.toString()})).sort((a,b)=>a.originalSalesInvoiceLineId.localeCompare(b.originalSalesInvoiceLineId))
 const expectedDigest=hash({invoiceId:doc.originalSalesInvoiceId,reason:doc.reason,lines:stable})
 const operationDigest=hash({invoiceId:doc.originalSalesInvoiceId,operationId:doc.idempotencyKey,reason:doc.reason,lines:stable})
 const legacyDigest=hash({invoiceId:doc.originalSalesInvoiceId,returnCode:doc.returnCode,reason:doc.reason,lines:stable})
 const audits=await tx.auditEvent.findMany({where:{...scope,resourceType:'SALES_RETURN',resourceId:doc.id,actionCode:'SALES_RETURN_CREATE_DRAFT',outcome:'SUCCESS'},take:2})
 const event=audits[0],snapshot=event?.afterSnapshot
 if(audits.length!==1||!event||!isInventoryRecord(snapshot)||event.resourceVersionAfter!==1||event.actorUserId!==doc.createdById||event.afterStateHash!==hash(snapshot)||snapshot.sourceDigest!==doc.sourceEventId||(doc.sourceEventId!==expectedDigest&&doc.sourceEventId!==legacyDigest&&doc.sourceEventId!==operationDigest)||snapshot.originalSalesInvoiceId!==doc.originalSalesInvoiceId||snapshot.lineCount!==doc.lines.length||snapshot.status!=='DRAFT')return conflict()
 const invoiceScope={legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:doc.originalSalesInvoiceId}
 await requireScope(tx,actor,invoiceScope)
 const {quantities,history}=await salesReturnPriorQuantities(tx,{...scope,originalSalesInvoiceId:doc.originalSalesInvoiceId},doc)
 if(history.pending?.id!==docId||history.pending.status!=='DRAFT')return conflict()
 const {readVerifiedSalesReturnCredits}=await import('./sales-returns.posting')
 const s=await loadInvoice(tx,actor,invoiceScope,readVerifiedSalesReturnCredits)
 if(doc.customerPartyId!==s.customerId||!s.invoice.deliveryNoteId)return conflict()
 const noteIds=[...new Set(s.invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
 const deliveries=await tx.deliveryNote.findMany({where:{...scope,id:{in:noteIds},salesOrderId:s.invoice.salesOrderId,status:'POSTED'},include:{lines:true}})
 if(!noteIds.includes(s.invoice.deliveryNoteId)||deliveries.length!==noteIds.length||deliveries.some(n=>!n.postedAt||!n.postedById))return conflict()
 const deliveryLines=deliveries.flatMap(n=>n.lines)
 const moves=await tx.stockMovement.findMany({where:{...scope,sourceType:'DELIVERY_NOTE',sourceDocumentId:{in:noteIds},movementType:'SALES_ISSUE'},take:101})
 if(moves.length!==deliveryLines.length||moves.length>100)return conflict()
 const used=new Set<string>(),blockers=['RETURN_FINANCIAL_POSTING_NOT_ENABLED']
 let credit=0n,cost=0n
 for(const line of doc.lines){
   const original=s.invoice.lines.find(row=>row.id===line.originalSalesInvoiceLineId)
   const delivered=deliveryLines.find(row=>row.id===original?.deliveryNoteLineId&&row.deliveryNoteId===original?.deliveryNoteId&&row.warehouseId===original?.warehouseId)
   const move=moves.find(row=>row.id===delivered?.sourceStockMovementId)
   if(!original||!delivered||!move||move.sourceDocumentId!==delivered.deliveryNoteId||move.warehouseId!==original.warehouseId||used.has(original.id)||line.status!=='DRAFT'||line.originalSalesInvoiceId!==s.invoice.id||line.productId!==original.productId||line.productVariantId!==original.productVariantId||line.unitId!==original.unitId||line.warehouseId!==original.warehouseId||line.quantityScale!==original.quantityScale||line.baseQuantityScale!==original.baseQuantityScale||line.currencyCode!==s.currencyCode||line.conversionNumerator!==original.conversionNumerator||line.conversionDenominator!==original.conversionDenominator||original.requiresLotTracking||original.requiresSerialTracking||original.requiresExpiryCheck||!original.isStockItem||line.returnedQuantityScaled<=0n||line.returnedQuantityScaled>original.invoicedQuantityScaled||original.invoicedQuantityScaled<=0n||original.returnedQuantityScaled!==0n||line.discountMinor!==0n||line.taxMinor!==0n||original.discountMinor!==0n||original.taxMinor!==0n||line.grossAmountMinor!==line.lineTotalMinor||line.taxableAmountMinor!==line.lineTotalMinor||line.lineTotalMinor<=0n||original.lineTotalMinor*line.returnedQuantityScaled!==line.lineTotalMinor*original.invoicedQuantityScaled||line.returnedBaseQuantityScaled*original.invoicedQuantityScaled!==original.invoicedBaseQuantityScaled*line.returnedQuantityScaled||move.totalCostMinor===null||move.costCurrencyCode!==s.baseCurrencyCode||move.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||move.quantityDeltaScaled!==-original.invoicedQuantityScaled||move.baseQuantityDeltaScaled!==-original.invoicedBaseQuantityScaled||move.unitId!==original.unitId||move.quantityScale!==original.quantityScale||move.baseQuantityScale!==original.baseQuantityScale||move.conversionNumerator!==original.conversionNumerator||move.conversionDenominator!==original.conversionDenominator||move.lotId||move.serialNumberId)return conflict()
   used.add(original.id)
   credit+=line.lineTotalMinor
   cost+=allocateReturnCost(move.totalCostMinor,original.invoicedQuantityScaled,quantities.get(original.id)??0n,line.returnedQuantityScaled)
   if(line.condition!=='GOOD'||line.disposition!=='RESTOCK'||line.qualityInspectionPassed!==true||!line.inspectedAt||line.restockQuantityScaled!==line.returnedQuantityScaled||line.restockBaseQuantityScaled!==line.returnedBaseQuantityScaled){if(!blockers.includes('INSPECTION_REQUIRED'))blockers.push('INSPECTION_REQUIRED')}
 }
 if(credit<=0n||credit>MAX||cost<0n||cost>MAX||credit+cost>MAX||snapshot.totalMinor!==credit.toString())return conflict()
 if(cost===0n)blockers.push('ZERO_COST_REVIEW_REQUIRED')
 const baseCurrency=await tx.currency.findFirst({where:{code:s.baseCurrencyCode},select:{minorUnits:true}})
 if(!baseCurrency||baseCurrency.minorUnits<0||baseCurrency.minorUnits>6)return conflict()
 const amounts=calculateReturnCredit(s.total,s.paid-s.refunded,s.credited,credit)
 return {legalEntityId:q.legalEntityId,branchId:q.branchId,salesReturnId:doc.id,version:doc.version,currencyCode:s.currencyCode,minorUnits:s.minorUnits,creditMinor:credit.toString(),costMinor:cost.toString(),costCurrencyCode:s.baseCurrencyCode,costMinorUnits:baseCurrency.minorUnits,outstandingBeforeMinor:amounts.outstandingBefore.toString(),outstandingAfterMinor:amounts.outstandingAfter.toString(),customerCreditAfterMinor:amounts.customerCreditAfter.toString(),fingerprint:null,blockers,canPost:false}
}
export const salesReturnCreditPlanService={async preview(context:RpcContext,q:SalesReturnCreditScope):Promise<SalesReturnCreditPreview>{
 if(!isSalesReturnCreditScope(q))throw new RpcFault('INVALID_PAYLOAD')
 const actor=await authorizeSalesReturn(context,q,false)
 const finance=await authorize(context,q)
 const inventory=await authorizeInventoryOperation(context,INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,q.legalEntityId,q.branchId)
 if([finance,inventory].some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.membershipId!==actor.membershipId||a.deviceId!==actor.deviceId||a.sessionId!==actor.sessionId))throw new RpcFault('ACCESS_DENIED')
 const db=await connectDatabase()
 return db.$transaction(tx=>planSalesReturnCredit(tx,actor,q))
}}
