// src/main/modules/sales/sales.direct.service.ts
import { OperationFault } from '../../platform/ipc/operation-fault'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { SALES_RPC_ERROR_CODES } from '../../../shared/contracts/rpc'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import type { SalesActor } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeTaxOperation, TAX_PERMISSIONS } from '../tax/tax.permissions'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice, accountingFailure } from '../accounting/accounting.access'
import { authorizePaymentMethodManage } from '../payments/payments.access'
import { createSalesDraft } from './sales.orders.workflow'
import { confirmLocalSalesOrder } from './sales.orders.lifecycle.workflow'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'
import { verifySalesScope, verifySalesCustomer, verifySalesWarehouse } from './sales.orders.eligibility'
import { createSalesDeliveryDraft } from './sales.deliveries.draft.workflow'
import { postSalesDeliveryStock } from './sales.deliveries.posting.workflow'
import { createSalesInvoiceDraft } from './sales.invoices.draft.workflow'
import { approveLocalSalesInvoice } from './sales.invoices.readiness.service'
import { postSalesInvoice, verifyPostedSalesJournal } from './sales.invoices.posting'
import { prepareSalesAccounting } from './sales.invoices.accounting-setup'
import { authorize as authorizeReceipt, requireScope as requireReceiptScope, loadInvoice, configuration, postSalesSettlementInTransaction } from './sales.settlement.service'
import { prepareSalesReceiptSetup } from './sales.settlement.setup'
import { isDirectSaleRequest, isMatchingDirectSaleResult } from '../../../shared/contracts/sales/sales-direct'
import type { DirectSaleRequest, DirectSaleResult } from '../../../shared/contracts/sales/sales-direct'

import { readSalesFx } from './sales.exchange-rate.service'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { balanceIdentityWhere, rescaleStockQuantity, assertInventoryInt64 } from '../inventory/inventory.balances.projection'

type Tx=Prisma.TransactionClient
const fail=():never=>{throw new RpcFault('CONFLICT')}
const hash=(v:unknown):string=>createHash('sha256').update(JSON.stringify(v,(_,x:unknown)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x)).digest('hex')
export function directSaleKeys(q:DirectSaleRequest) {
  const base=hash(['direct-sale-v1',q.order.idempotencyKey])
  return {order:`direct-order:${base}`,delivery:`direct-delivery:${base}`,invoice:`direct-invoice:${base}`,receipt:`direct-receipt:${base}`}
}
async function authorize(context:RpcContext,q:DirectSaleRequest):Promise<SalesActor>{
  const {legalEntityId,branchId}=q.order
  const actor=await authorizeSalesOperation(context,SALES_PERMISSIONS.ORDERS_MANAGE,legalEntityId,branchId)
  const permissions=[SALES_PERMISSIONS.ORDERS_VIEW,SALES_PERMISSIONS.ORDERS_LOCAL_CONFIRM,SALES_PERMISSIONS.DELIVERIES_VIEW,SALES_PERMISSIONS.DELIVERIES_MANAGE,SALES_PERMISSIONS.DELIVERIES_LOCAL_POST,SALES_PERMISSIONS.INVOICES_VIEW,SALES_PERMISSIONS.INVOICES_MANAGE,SALES_PERMISSIONS.INVOICES_POST] as const
  const others=await Promise.all([
    ...permissions.map(p=>authorizeSalesOperation(context,p,legalEntityId,branchId)),
    authorizeTaxOperation(context,TAX_PERMISSIONS.CALCULATE),
    authorizePartiesOperation(context,PARTIES_PERMISSIONS.VIEW),authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW),
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,legalEntityId),authorizeAccounting(context,ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE,legalEntityId),
    ...(q.mode!=='CREDIT'?[authorizeReceipt(context,q.order)]:[]),
    ...(q.allowSetup?[authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,legalEntityId),authorizeAccounting(context,ACCOUNTING_PERMISSIONS.PERIODS_VIEW,legalEntityId),authorizePartiesOperation(context,PARTIES_PERMISSIONS.MANAGE),authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_MANAGE),...(q.mode!=='CREDIT'?[authorizePaymentMethodManage(context)]:[])]:[])
  ])
  if(others.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.deviceId!==actor.deviceId||a.membershipId!==actor.membershipId||a.sessionId!==actor.sessionId))throw new RpcFault('ACCESS_DENIED')
  return actor
}
async function log(tx:Tx,actor:SalesActor,q:DirectSaleRequest,r:DirectSaleResult,version:number):Promise<void>{
  const scope={tenantId:actor.tenantId,legalEntityId:q.order.legalEntityId,branchId:q.order.branchId}
  const originNodeKey=`desktop:${actor.deviceId}`,chainKey=`sales.direct.v1:${originNodeKey}`
  const last=await tx.auditEvent.findFirst({where:{tenantId:actor.tenantId,chainKey},orderBy:{chainSequence:'desc'},select:{chainSequence:true,eventHash:true}})
  const chainSequence=(last?.chainSequence??0n)+1n
  if(chainSequence>9223372036854775807n)return fail()
  const eventId=randomUUID(),occurredAt=new Date(),afterSnapshot={requestDigest:hash(q),result:{...r}}
  const envelope={...scope,eventId,chainKey,chainSequence:chainSequence.toString(),previousEventHash:last?.eventHash??null,actorUserId:actor.userId,actorDeviceId:actor.deviceId,resourceId:r.orderId,occurredAt:occurredAt.toISOString(),afterSnapshot}
  await tx.auditEvent.create({data:{...scope,eventId,actorUserId:actor.userId,actorMembershipId:actor.membershipId,actorDeviceId:actor.deviceId,actorKind:'USER',category:'BUSINESS_OPERATION',outcome:'SUCCESS',origin:'DESKTOP',actionCode:'SALES_DIRECT_EXECUTE',resourceType:'SALES_ORDER',resourceId:r.orderId,resourceLegalEntityId:scope.legalEntityId,resourceBranchId:scope.branchId,resourceVersionAfter:version,afterSnapshot,afterStateHash:hash(afterSnapshot),containsPersonalData:false,containsSensitiveData:false,isFinancialEvent:true,sensitivity:'INTERNAL',retentionClass:'BUSINESS',redactionPolicyKey:'sales.direct.v1',payloadRedacted:true,payloadOmitted:false,originNodeKey,originDeviceId:actor.deviceId,chainKey,chainSequence,previousEventHash:last?.eventHash??null,eventHash:hash(envelope),hashAlgorithm:'SHA-256',canonicalizationVersion:1,metadata:{version:1},occurredAt}})
}
export async function executeDirectSale(tx:Tx,actor:SalesActor,q:DirectSaleRequest,markStage:(stage:string)=>void=()=>{}):Promise<DirectSaleResult>{
  if(!isDirectSaleRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  const {legalEntityId,branchId}=q.order, scope={legalEntityId,branchId}, dbScope={tenantId:actor.tenantId,...scope}, keys=directSaleKeys(q)
  markStage('scope')
  await verifySalesScope(tx,actor,legalEntityId,branchId)
  markStage('accounting-device')
  await requireAccountingDevice(tx,actor,legalEntityId,branchId)
  markStage('customer')
  await verifySalesCustomer(tx,actor,q.order.customerPartyId,true)
  markStage('owner-policy')
  if(await localSalesOwnerBlocker(tx,actor,legalEntityId,branchId))throw new RpcFault('ACCESS_DENIED')
  markStage('idempotency-lookup')
  const previous=await tx.salesOrder.findFirst({where:{tenantId:actor.tenantId,branchId,idempotencyKey:keys.order}})
  if(previous){
    if(previous.legalEntityId!==legalEntityId||previous.createdById!==actor.userId||previous.originDeviceId!==actor.deviceId||previous.customerPartyId!==q.order.customerPartyId)return fail()
    markStage('idempotency-audit')
    const events=await tx.auditEvent.findMany({where:{...dbScope,resourceType:'SALES_ORDER',resourceId:previous.id,actionCode:'SALES_DIRECT_EXECUTE',outcome:'SUCCESS'},take:2})
    const event=events[0],snapshot=event?.afterSnapshot
    if(events.length!==1||!event||event.actorUserId!==actor.userId||event.actorDeviceId!==actor.deviceId||!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||snapshot.requestDigest!==hash(q)||event.afterStateHash!==hash(snapshot)||!isMatchingDirectSaleResult(snapshot.result,q))return fail()
    const r=snapshot.result
    markStage('idempotency-invoice')
    const invoice=await tx.salesInvoice.findFirst({where:{...dbScope,id:r.invoiceId,salesOrderId:previous.id,deliveryNoteId:r.deliveryId,idempotencyKey:keys.invoice},include:{lines:true,currencyTotals:true}})
    markStage('idempotency-delivery')
    const delivery=await tx.deliveryNote.findFirst({where:{...dbScope,id:r.deliveryId,salesOrderId:previous.id,idempotencyKey:keys.delivery,status:'POSTED'}})
    markStage('idempotency-journal')
    if(r.orderId!==previous.id||r.orderCode!==previous.orderCode||!invoice||invoice.invoiceCode!==r.invoiceCode||invoice.customerPartyId!==q.order.customerPartyId||!delivery||delivery.deliveryCode!==r.deliveryCode||invoice.currencyTotals.length!==1||invoice.currencyTotals[0].totalAmountMinor.toString()!==r.totalMinor||invoice.currencyTotals[0].currencyCode!==r.currencyCode||await verifyPostedSalesJournal(tx,actor,invoice)!==r.journalCode)return fail()
    if(q.mode!=='CREDIT'){
      markStage('idempotency-receipt')
      const invoiceScope={...scope,invoiceId:invoice.id}
      await requireReceiptScope(tx,actor,invoiceScope)
      const state=await loadInvoice(tx,actor,invoiceScope)
      const payment=state.payments.find(p=>p.idempotencyKey===keys.receipt)
      if(!payment||payment.amountMinor.toString()!==r.receivedMinor||payment.paymentCode!==r.receiptCode||payment.journalEntries[0]?.entryCode!==r.receiptJournalCode)return fail()
    }
    return r
  }
  // Legacy requests may replay a completed sale, but new writes require a quote for every line.
  if (!q.expectedLines) throw new RpcFault('SALES_PRICE_REQUIRED')
  const fx=await readSalesFx(tx,{tenantId:actor.tenantId,legalEntityId},q.currencyCode,new Date())
  if(q.expectedLines.some(l=>l.fxRateReference!==fx.reference))throw new RpcFault('SALES_PRICE_CHANGED')
  markStage('stock-preflight')
  await verifySalesWarehouse(tx,actor,legalEntityId,branchId,q.order.fulfillmentWarehouseId)
  const groups=new Map<string,typeof q.order.lines[number][]>()
  for(const line of q.order.lines){
    const identity={...dbScope,warehouseId:q.order.fulfillmentWarehouseId,productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId,storageLocationId:null,storageBinId:null,lotId:null,serialNumberId:null}
    const key=deriveStockBalanceKey(identity)
    const rows=groups.get(key)??[]
    rows.push(line);groups.set(key,rows)
  }
  // Keep every identity predicate; load the requested balances once in this transaction.
  const balances = await tx.stockBalance.findMany({where:{...dbScope,warehouseId:q.order.fulfillmentWarehouseId,
    OR:[...groups].map(([balanceKey,lines])=>({...balanceIdentityWhere({...dbScope,warehouseId:q.order.fulfillmentWarehouseId,
      productId:lines[0].productId,productVariantId:lines[0].productVariantId,unitId:lines[0].unitId,
      storageLocationId:null,storageBinId:null,lotId:null}),balanceKey}))},
    select:{balanceKey:true,status:true,availableQuantityScaled:true,quantityScale:true}})
  const byKey=new Map(balances.map(balance=>[balance.balanceKey,balance]))
  if(byKey.size!==balances.length)throw new RpcFault('SALES_STOCK_UNVERIFIED')
  for(const [balanceKey,lines] of groups){
    const balance=byKey.get(balanceKey)
    if (!balance || balance.status !== 'CURRENT') throw new RpcFault('SALES_STOCK_UNVERIFIED')
    let required=0n
    for(const item of lines)required=assertInventoryInt64(required+rescaleStockQuantity(BigInt(item.orderedQuantityScaled),item.quantityScale,balance.quantityScale))
    if (required <= 0n || balance.availableQuantityScaled < required) throw new RpcFault('SALES_STOCK_INSUFFICIENT')
  }
  markStage('order-create')
  const order=await createSalesDraft(tx,actor,{...q.order,idempotencyKey:keys.order},true)
  const expected = new Map(q.expectedLines.map(line => [line.lineKey, line]))
  if (order.lines.length !== expected.size || order.lines.some(line => {
    const quote = expected.get(line.lineKey)
    return !quote || line.priceListId !== quote.priceListId ||
      line.priceListItemIdSnapshot !== quote.priceListItemId ||
      line.unitPriceScaled !== quote.unitPriceScaled || line.unitPriceScale !== quote.unitPriceScale ||
      line.grossAmountMinor !== quote.grossAmountMinor
  })) throw new RpcFault('SALES_PRICE_CHANGED')
  markStage('order-confirm')
  const confirmed=await confirmLocalSalesOrder(tx,actor,{...scope,orderId:order.id,version:order.version,confirmed:true,acceptsCustomerCredit:true},true)
  markStage('delivery-create')
  const delivery=await createSalesDeliveryDraft(tx,actor,{...scope,orderId:order.id,orderVersion:confirmed.version,warehouseId:q.order.fulfillmentWarehouseId,idempotencyKey:keys.delivery,deliveryMethod:'CUSTOMER_PICKUP',lines:order.lines.map(l=>({salesOrderLineId:l.id,requestedQuantityScaled:l.orderedQuantityScaled}))},true)
  markStage('delivery-post-stock')
  await postSalesDeliveryStock(tx,actor,{...scope,deliveryId:delivery.id,version:delivery.version,confirmed:true},true)
  markStage('invoice-create')
  const draft=await createSalesInvoiceDraft(tx,actor,{...scope,deliveryId:delivery.id,idempotencyKey:keys.invoice,...(q.labor?{labor:q.labor}:{})},true)
  markStage('invoice-approve')
  const approved=await approveLocalSalesInvoice(tx,actor,{...scope,invoiceId:draft.id,version:draft.version,confirmed:true,acceptsCustomerCredit:true})
  const invoiceScope={...scope,invoiceId:approved.id}
  markStage('invoice-read')
  const invoice=await tx.salesInvoice.findFirst({where:{...dbScope,id:approved.id},include:{lines:true,currencyTotals:true}})
  if(!invoice||invoice.currencyTotals.length!==1||invoice.currencyTotals[0].currencyCode!==q.currencyCode||invoice.currencyTotals[0].totalAmountMinor.toString()!==q.expectedTotalMinor)throw new RpcFault('SALES_PRICE_CHANGED')
  if(q.allowSetup){
    markStage('accounting-setup')
    const setupScope={...invoiceScope,version:approved.version},preview=await prepareSalesAccounting(tx,actor,setupScope,new Date())
    if(preview.status==='PREVIEW'&&preview.fingerprint){const applied=await prepareSalesAccounting(tx,actor,{...setupScope,fingerprint:preview.fingerprint,confirmed:true},new Date());if (applied.status!=='APPLIED'&&applied.status!=='READY') throw new OperationFault('CONFLICT', applied.blocker ?? 'ACCOUNTING_SETUP_NOT_READY')}
    else if (preview.status!=='READY') throw new OperationFault('CONFLICT', preview.blocker ?? 'ACCOUNTING_SETUP_NOT_READY')
  }
  markStage('invoice-post')
  await postSalesInvoice(tx,actor,invoice,{...invoiceScope,version:approved.version,confirmed:true})
  markStage('posted-invoice-read')
  const posted=await tx.salesInvoice.findFirst({where:{...dbScope,id:invoice.id},include:{lines:true,currencyTotals:true}})
  if(!posted)return fail()
  markStage('posted-journal-verify')
  const journalCode=await verifyPostedSalesJournal(tx,actor,posted)
  if(!journalCode)return fail()
  let receiptCode:string|null=null,receiptJournalCode:string|null=null
  if(q.mode!=='CREDIT'){
    markStage('receipt-scope')
    await requireReceiptScope(tx,actor,invoiceScope)
    if(q.allowSetup){
      markStage('receipt-setup')
      const preview=await prepareSalesReceiptSetup(tx,actor,invoiceScope,new Date())
      if(preview.status==='PREVIEW'&&preview.fingerprint){const applied=await prepareSalesReceiptSetup(tx,actor,{...invoiceScope,fingerprint:preview.fingerprint,confirmed:true},new Date());if (applied.status!=='APPLIED'&&applied.status!=='READY') throw new OperationFault('CONFLICT', applied.blocker ?? 'RECEIPT_SETUP_NOT_READY')}
      else if (preview.status!=='READY') throw new OperationFault('CONFLICT', preview.blocker ?? 'RECEIPT_SETUP_NOT_READY')
    }
    markStage('receipt-configuration')
    const state=await loadInvoice(tx,actor,invoiceScope),config=await configuration(tx,state,new Date())
    if(config.blocker!==null||state.outstanding.toString()!==q.expectedTotalMinor)throw new RpcFault('SALES_RECEIPT_BLOCKED')
    markStage('receipt-post')
    const receipt=await postSalesSettlementInTransaction(tx,actor,{...invoiceScope,version:posted.version,currencyCode:q.currencyCode,amountMinor:q.receivedMinor,expectedOutstandingMinor:state.outstanding.toString(),configurationFingerprint:config.fingerprint,idempotencyKey:keys.receipt,confirmed:true}, undefined, true)
    receiptCode=receipt.paymentCode;receiptJournalCode=receipt.journalCode
  }
  const result:DirectSaleResult={...scope,orderId:order.id,orderCode:order.orderCode,deliveryId:delivery.id,deliveryCode:delivery.deliveryCode,invoiceId:posted.id,invoiceCode:posted.invoiceCode,journalCode,receiptCode,receiptJournalCode,currencyCode:q.currencyCode,totalMinor:q.expectedTotalMinor,receivedMinor:q.receivedMinor,outstandingMinor:(BigInt(q.expectedTotalMinor)-BigInt(q.receivedMinor)).toString(),idempotencyKey:q.order.idempotencyKey}
  if(!isMatchingDirectSaleResult(result,q))return fail()
  markStage('final-order-read')
  const finalOrder=await tx.salesOrder.findFirst({where:{...dbScope,id:order.id},select:{version:true}})
  if(!finalOrder)return fail()
  markStage('direct-sale-audit')
  await log(tx,actor,q,result,finalOrder.version)
  return result
}
export function salesDirectValidationDiagnostic(error:unknown): {operation:string|null;field:string|null;reason:string;expectedType:string|null;providedType:string|null}|null {
  if(!(error instanceof Error)||error.name!=='PrismaClientValidationError')return null
  const message=error.message.replace(/\u001b\[[0-9;]*m/g,'')
  const operation=message.match(/\b([a-z][A-Za-z0-9_]*)\.(findUniqueOrThrow|findFirstOrThrow|findUnique|findFirst|findMany|createManyAndReturn|createMany|create|updateManyAndReturn|updateMany|update|deleteMany|delete|upsert|count|aggregate|groupBy)\s*\(/)?.slice(1,3).join('.')??null
  const unknown=message.match(/\bUnknown (?:argument|field) `([A-Za-z_][A-Za-z0-9_]{0,79})`/)
  const missing=message.match(/\bArgument `([A-Za-z_][A-Za-z0-9_]{0,79})` is missing\b/)
  const invalid=message.match(/\bArgument `([A-Za-z_][A-Za-z0-9_]{0,79})`:\s*Invalid value provided\b/)
  const generic=message.match(/\bArgument `([A-Za-z_][A-Za-z0-9_]{0,79})`/)
  const types=message.match(/\bExpected ([A-Za-z_][A-Za-z0-9_]{0,79}(?:\[\])?), provided ([A-Za-z_][A-Za-z0-9_]{0,79}(?:\[\])?)\b/)
  return {operation,field:(unknown??missing??invalid??generic)?.[1]??null,reason:unknown?'UNKNOWN_FIELD_OR_ARGUMENT':missing?'MISSING_ARGUMENT':invalid?'INVALID_VALUE_TYPE':'VALIDATION_ERROR',expectedType:types?.[1]??null,providedType:types?.[2]??null}
}
function reportSalesDirectFailure(context:RpcContext,stage:string,error:unknown):void {
  const detail=salesDirectValidationDiagnostic(error)
  if (detail) {
    console.error('[MetaBase] Sales direct validation failed:', { requestId: context.requestId, stage, ...detail })
    return
  }
  const prismaCode = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined
  const code = error instanceof RpcFault ? error.code :
    prismaCode === 'P2002' || prismaCode === 'P2034' ? 'CONFLICT' :
    prismaCode === 'P2003' || prismaCode === 'P2025' ? 'INVALID_REQUEST' : 'INTERNAL_ERROR'
  console.error('[MetaBase] Sales direct failed:', {
    requestId: context.requestId,
    stage,
    code,
    reason: error instanceof OperationFault ? error.reason : prismaCode ?? 'UNSPECIFIED'
  })
}
// These codes are returned only when the transaction has rejected. Keep ambiguous
// commit/replay errors on the original request so retry cannot create a second sale.
function directRollbackFault(stage: string, error: unknown): RpcFault | null {
  if (stage.startsWith('idempotency-') || stage === 'scope' || stage === 'accounting-device' ||
    stage === 'customer' || stage === 'owner-policy' || stage === 'transaction-start') return null
  if (!(error instanceof RpcFault)) return null
  if (SALES_RPC_ERROR_CODES.some(code => code === error.code)) return error
  if (error.code !== 'CONFLICT' && error.code !== 'INVALID_REQUEST') return null
  if (stage.startsWith('receipt-')) return new RpcFault('SALES_RECEIPT_BLOCKED')
  if (stage.startsWith('invoice-') || stage === 'accounting-setup' || stage.startsWith('posted-'))
    return new RpcFault('SALES_ACCOUNTING_BLOCKED')
  if (stage.startsWith('delivery-')) return new RpcFault('SALES_DELIVERY_BLOCKED')
  if (stage.startsWith('order-')) return new RpcFault('SALES_ORDER_BLOCKED')
  if (stage === 'stock-preflight') return new RpcFault('SALES_STOCK_UNVERIFIED')
  return null
}
export const salesDirectService={async execute(context:RpcContext,q:DirectSaleRequest):Promise<DirectSaleResult>{
  if(!isDirectSaleRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  let stage='authorization'
  const actor=await authorize(context,q).catch((error:unknown)=>{reportSalesDirectFailure(context,stage,error);throw error})
  stage='database-connect'
  const db=await connectDatabase().catch((error:unknown)=>{reportSalesDirectFailure(context,stage,error);throw error})
  stage='transaction-start'
  try{return await db.$transaction(tx=>executeDirectSale(tx,actor,q,value=>{stage=value}),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000})}catch(error:unknown){reportSalesDirectFailure(context,stage,error);const known=directRollbackFault(stage,error);if(known)throw known;return accountingFailure(error)}
}}
