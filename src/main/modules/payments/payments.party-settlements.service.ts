import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { authorizeAccounting,ACCOUNTING_PERMISSIONS,requireAccountingDevice,accountingFailure } from '../accounting/accounting.access'
import { authorizePartiesOperation,PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { localSalesOwnerBlocker } from '../sales/sales.orders.lifecycle.approval'
import * as sales from '../sales/sales.settlement.service'
import * as purchase from '../purchasing/purchasing.settlement.service'
import { prepareSalesReceiptSetup } from '../sales/sales.settlement.setup'
import { prepareSettlement as preparePurchaseSettlement } from '../purchasing/purchasing.settlement.setup'
import {authorizeFeatureOperation} from '../../platform/authorization/feature.authorization'
import {authorizePurchaseReturnOperation,PURCHASE_RETURN_PERMISSIONS} from '../purchase-returns/purchase-returns.permission-definitions'
import {SALES_RETURNS_PERMISSIONS} from '../sales-returns/sales-returns.access'
import { authorizeSalesOperation,SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePurchasingOperation,PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { authorizeSensitivePayment,authorizePaymentMethodManage,PAYMENTS_PERMISSIONS,requirePaymentsActiveDevice,samePaymentsActor } from './payments.access'
import { paymentWorkflowDigest } from './payments.workflow.audit'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { resolvePaymentReference } from './payments.numbering'
import { prepareSettlementOptions,postPartySettlement,readCashConfiguration } from './payments.party-settlements.posting'
import { reversePartySettlement } from './payments.party-reversal.service'
import { readPartySettlementDirectory,readPartySettlementHistory,readPartySettlementTargets,readPaymentReceipt,parseInvoiceReceiptSnapshot,type InvoiceReceiptSnapshot } from './payments.party-statement.service'
import { readSettlementAccount,requireSettlementAccount,readCashPosition,partyProofInclude,settlementSnapshot,fail,type Tx,type Scope } from './payments.party-settlements.integrity'
import { PARTY_SETTLEMENT_SOURCE,settlementDirection,type PartySettlementAccountQuery,type PartySettlementHistoryQuery,type PartySettlementTargetQuery,type PartySettlementOptionsRequest,type PartySettlementOptions,type PartySettlementPost,type PartySettlementReverse,type PartySettlementReceipt } from '../../../shared/contracts/payments/party-settlements'
import type { PaymentBranchScope } from '../../../shared/contracts/payments/payment-common'
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000} as const
const compare=(actor:AuthorizedFeatureActor,others:AuthorizedFeatureActor[])=>{if(others.some(a=>!samePaymentsActor(actor,a)))throw new RpcFault('ACCESS_DENIED')}
export async function authorizePartySettlementRead(ctx:RpcContext,q:PaymentBranchScope){
 const actor=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId)
 compare(actor,await Promise.all([authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW,q.legalEntityId,q.branchId),authorizePartiesOperation(ctx,PARTIES_PERMISSIONS.VIEW),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.JOURNALS_VIEW,q.legalEntityId)]))
 return actor
}
async function authorizeInvoiceRead(ctx:RpcContext,q:PaymentBranchScope,actor:AuthorizedFeatureActor,accountType:'RECEIVABLE'|'PAYABLE'){
 const a=accountType==='RECEIVABLE'?await authorizeSalesOperation(ctx,SALES_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId):await authorizePurchasingOperation(ctx,PURCHASING_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId)
 compare(actor,[a])
}
async function authorizeWrite(ctx:RpcContext,q:PaymentBranchScope,actor:AuthorizedFeatureActor,direction:'RECEIPT'|'DISBURSEMENT',reverse=false){
 const perms=[direction==='RECEIPT'?PAYMENTS_PERMISSIONS.RECEIPTS_MANAGE:PAYMENTS_PERMISSIONS.DISBURSEMENTS_MANAGE,PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE,PAYMENTS_PERMISSIONS.LIFECYCLE_MANAGE,...(reverse?[PAYMENTS_PERMISSIONS.REFUNDS_MANAGE,direction==='RECEIPT'?PAYMENTS_PERMISSIONS.DISBURSEMENTS_MANAGE:PAYMENTS_PERMISSIONS.RECEIPTS_MANAGE]:[])]
 compare(actor,await Promise.all([...perms.map(p=>authorizeSensitivePayment(ctx,p,q.legalEntityId,q.branchId)),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,q.legalEntityId),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE,q.legalEntityId),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,q.legalEntityId),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.PERIODS_MANAGE,q.legalEntityId),authorizePaymentMethodManage(ctx)]))
}
async function requireScope(tx:Tx,actor:AuthorizedFeatureActor,q:PaymentBranchScope,write=false):Promise<Scope>{
 await requirePaymentsActiveDevice(tx,actor,q.legalEntityId,q.branchId)
 await requireAccountingDevice(tx,actor,q.legalEntityId,q.branchId)
 if(write&&(await localSalesOwnerBlocker(tx,actor,q.legalEntityId,q.branchId)||await tx.userMembership.count({where:{tenantId:actor.tenantId,status:{notIn:['REVOKED','LEFT']}}})!==1))throw new RpcFault('ACCESS_DENIED')
 return {tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
}
async function readInvoiceOptions(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PartySettlementOptionsRequest,now:Date){
 if(q.operation!=='SETTLE'||q.targetKind!=='INVOICE'||!q.targetId)return fail()
 const {account,view}=await readSettlementAccount(tx,scope,q.accountId);requireSettlementAccount(account)
 const direction=settlementDirection(account.accountType,'SETTLE'),ref={legalEntityId:scope.legalEntityId,branchId:scope.branchId,invoiceId:q.targetId}
 const incoming=account.accountType==='RECEIVABLE'
 const state=incoming?await sales.loadInvoice(tx,actor,ref,readVerifiedSalesReturnCredits):await purchase.loadInvoice(tx,actor,ref)
 if(state.account.id!==account.id||state.currencyCode!==account.currencyCode)return fail()
 const configuration=incoming?await sales.configuration(tx,state as Awaited<ReturnType<typeof sales.loadInvoice>>,now):await purchase.configuration(tx,state as Awaited<ReturnType<typeof purchase.loadInvoice>>,now)
 let blocker:string|null=configuration.blocker
 let setupHash:string|null=null
 if(blocker==='RULES_NOT_READY'&&state.outstanding>0n){
  // Preview only; actual setup is included in the confirmed posting transaction.
  if(incoming){
   const setup=await prepareSalesReceiptSetup(tx,actor,ref,now,readVerifiedSalesReturnCredits)
   if(setup.status==='PREVIEW'&&setup.fingerprint){setupHash=setup.fingerprint;blocker=null}
  }else{
   const setup=await preparePurchaseSettlement(tx,actor,{...ref,action:'PREVIEW'},now)
   if(!setup.applied){setupHash=setup.fingerprint;blocker=null}
  }
 }
 const currencies=await readOpeningCurrencies(tx,{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId})
 const rate=currencies.currencies.find(c=>c.code===state.currencyCode)
 if(!rate)return fail()
 const base=currencies.baseCurrencyCode
 // Use the actual selected posting-rule cash account when already configured.
 // A foreign invoice currency is not the entity's accounting base.
 const cash=configuration.blocker===null?{cash:configuration.cash,method:configuration.method,position:await readCashPosition(tx,scope,configuration.cash,state.currencyCode,base,now)}:await readCashConfiguration(tx,scope,state.currencyCode,base,direction,now)
 if(!rate.rate&&blocker===null)blocker='FX_RATE_REQUIRED' 
 if(state.outstanding<=0n||BigInt(view.balanceMinor)<=0n)blocker='NO_OUTSTANDING'
 else if(!incoming&&cash.position.native===0n)blocker='INSUFFICIENT_CASH'
 const target={id:q.targetId,kind:'INVOICE' as const,code:state.invoice.invoiceCode,date:state.invoice.invoiceDate.toISOString(),description:null,amountMinor:state.total.toString(),outstandingMinor:state.outstanding.toString(),verified:true}
 const fingerprint=paymentWorkflowDigest(['party-invoice-options-v1',scope,q.accountId,q.targetId,account.version,view.balanceMinor,state.invoice.version,state.outstanding.toString(),configuration.blocker===null?configuration.fingerprint:null,setupHash,base,rate.rate,rate.rateId,cash.cash?.id??null,cash.position.native.toString(),cash.position.book.toString()])
 const result:PartySettlementOptions={account:view,target,direction,cashMinor:cash.position.native.toString(),currencyRate:rate.rate,rateId:rate.rateId,methodName:configuration.blocker===null?configuration.method.name:cash.method?.name??null,blocker,fingerprint}
 return {result,ref,state,configuration,setupHash,incoming}
}
async function postInvoice(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,q:PartySettlementPost):Promise<PartySettlementReceipt>{
 const requestHash=paymentWorkflowDigest(['party-invoice-settlement-v1',actor.tenantId,actor.userId,actor.deviceId,q])
 const replay=await tx.payment.findFirst({where:{tenantId:scope.tenantId,branchId:scope.branchId,idempotencyKey:q.idempotencyKey},include:partyProofInclude})
 if(replay){
  const snap=parseInvoiceReceiptSnapshot(replay.internalNotes)
  if(replay.legalEntityId!==scope.legalEntityId||replay.partyAccountId!==q.accountId||replay.sourceDocumentId!==q.targetId||replay.createdById!==actor.userId||replay.originDeviceId!==actor.deviceId||snap?.requestHash!==requestHash)return fail()
  return readPaymentReceipt(tx,actor,scope,replay)
 }
 const now=new Date(),c=await readInvoiceOptions(tx,actor,scope,q,now),amount=BigInt(q.amountMinor)
 if(c.result.blocker||c.result.fingerprint!==q.fingerprint||c.result.account.balanceMinor!==q.expectedBalanceMinor||c.result.target?.outstandingMinor!==q.expectedOutstandingMinor||amount>BigInt(c.result.account.balanceMinor)||amount>c.state.outstanding)return fail()
 if(c.setupHash){
  if(c.incoming)await prepareSalesReceiptSetup(tx,actor,{...c.ref,fingerprint:c.setupHash,confirmed:true},now,readVerifiedSalesReturnCredits)
  else await preparePurchaseSettlement(tx,actor,{...c.ref,action:'APPLY',fingerprint:c.setupHash,confirmed:true},now)
 }
 const conf=c.incoming?await sales.configuration(tx,c.state as Awaited<ReturnType<typeof sales.loadInvoice>>,now):await purchase.configuration(tx,c.state as Awaited<ReturnType<typeof purchase.loadInvoice>>,now)
 if(conf.blocker!==null)return fail()
 const [store,user]=await Promise.all([tx.legalEntity.findFirst({where:{tenantId:scope.tenantId,id:scope.legalEntityId},select:{name:true}}),tx.user.findUnique({where:{id:actor.userId},select:{username:true}})])
 const codes=c.incoming?await sales.nextCodes(tx,c.state as Awaited<ReturnType<typeof sales.loadInvoice>>):await purchase.nextCodes(tx,c.state as Awaited<ReturnType<typeof purchase.loadInvoice>>)
 const reference=await resolvePaymentReference(tx,scope,q.accountId,codes.paymentCode,q.reference)
 const snapshot:InvoiceReceiptSnapshot={format:'party-invoice-settlement-v1',requestHash,before:c.result.account.balanceMinor,after:(BigInt(c.result.account.balanceMinor)-amount).toString(),reference,storeName:store?.name??'',operator:user?.username??actor.userId}
 const payload={...c.ref,version:c.state.invoice.version,currencyCode:c.state.currencyCode,amountMinor:q.amountMinor,expectedOutstandingMinor:c.state.outstanding.toString(),configurationFingerprint:conf.fingerprint,idempotencyKey:q.idempotencyKey,confirmed:true as const}
 const metadata={note:q.description,snapshot:JSON.stringify(snapshot),reference}
 const settled=c.incoming?await sales.postSalesSettlementInTransaction(tx,actor,{...payload,currencyCode:(c.state as Awaited<ReturnType<typeof sales.loadInvoice>>).currencyCode},readVerifiedSalesReturnCredits,false,metadata):await purchase.postPurchaseSettlementInTransaction(tx,actor,payload,metadata)
 const p=await tx.payment.findFirst({where:{...scope,id:settled.paymentId},include:partyProofInclude})
 if(!p||p.partyAccountId!==q.accountId||p.paymentCode!==codes.paymentCode||p.referenceNumber!==reference||parseInvoiceReceiptSnapshot(p.internalNotes)?.requestHash!==requestHash)return fail()
 if((await readSettlementAccount(tx,scope,q.accountId)).view.balanceMinor!==snapshot.after)return fail()
 return readPaymentReceipt(tx,actor,scope,p)
}
async function authorizeReturnRefund(ctx:RpcContext,q:PaymentBranchScope,actor:AuthorizedFeatureActor,kind:'RECEIVABLE'|'PAYABLE'){
 await authorizeInvoiceRead(ctx,q,actor,kind)
 compare(actor,[await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.REFUNDS_MANAGE,q.legalEntityId,q.branchId),kind==='RECEIVABLE'?await authorizeFeatureOperation(ctx,SALES_RETURNS_PERMISSIONS.REFUND,{scope:'BRANCH',legalEntityId:q.legalEntityId,branchId:q.branchId}):await authorizePurchaseReturnOperation(ctx,PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,q.legalEntityId,q.branchId)])
}
async function accountTypeFor(actor:AuthorizedFeatureActor,q:PaymentBranchScope,accountId:string){
 const db=await connectDatabase(),row=await db.partyAccount.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,id:accountId},select:{accountType:true}})
 if(!row)throw new RpcFault('INVALID_REQUEST')
 return row.accountType
}
export const partySettlementService={
 async accounts(ctx:RpcContext,q:PartySettlementAccountQuery){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase()
  if(q.invoiceId&&q.accountType!=='ALL')await authorizeInvoiceRead(ctx,q,actor,q.accountType)
  return db.$transaction(async tx=>readPartySettlementDirectory(tx,await requireScope(tx,actor,q),q),options)
 },
 async targets(ctx:RpcContext,q:PartySettlementTargetQuery){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase()
  if(q.kind==='INVOICE'||q.kind==='RETURN')await authorizeInvoiceRead(ctx,q,actor,await accountTypeFor(actor,q,q.accountId))
  return db.$transaction(async tx=>readPartySettlementTargets(tx,actor,await requireScope(tx,actor,q),q),options)
 },
 async history(ctx:RpcContext,q:PartySettlementHistoryQuery){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase()
  await authorizeInvoiceRead(ctx,q,actor,await accountTypeFor(actor,q,q.accountId))
  return db.$transaction(async tx=>readPartySettlementHistory(tx,actor,await requireScope(tx,actor,q),q),options)
 },
 async options(ctx:RpcContext,q:PartySettlementOptionsRequest):Promise<PartySettlementOptions>{
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase(),kind=await accountTypeFor(actor,q,q.accountId)
  await authorizeWrite(ctx,q,actor,settlementDirection(kind,q.operation))
  if(q.targetKind==='RETURN')await authorizeReturnRefund(ctx,q,actor,kind)
  if(q.targetKind==='INVOICE')compare(actor,[kind==='RECEIVABLE'?await sales.authorize(ctx,q):await purchase.authorize(ctx,q)])
  return db.$transaction(async tx=>{
   const scope=await requireScope(tx,actor,q,true)
   if(q.targetKind==='INVOICE')return (await readInvoiceOptions(tx,actor,scope,q,new Date())).result
   const c=await prepareSettlementOptions(tx,actor,scope,q,new Date())
   return {account:c.view,target:c.target?.view??null,direction:c.direction,cashMinor:c.cash.position.native.toString(),currencyRate:c.currency.rate,rateId:c.currency.rateId,methodName:c.cash.method?.name??null,blocker:c.blocker,fingerprint:c.fingerprint}
  },options)
 },
 async post(ctx:RpcContext,q:PartySettlementPost){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase(),kind=await accountTypeFor(actor,q,q.accountId)
  await authorizeWrite(ctx,q,actor,settlementDirection(kind,q.operation))
  if(q.targetKind==='RETURN')await authorizeReturnRefund(ctx,q,actor,kind)
  if(q.targetKind==='INVOICE')compare(actor,[kind==='RECEIVABLE'?await sales.authorize(ctx,q):await purchase.authorize(ctx,q)])
  try{return await db.$transaction(async tx=>{
   const scope=await requireScope(tx,actor,q,true),current=await readSettlementAccount(tx,scope,q.accountId)
   if(current.account.accountType!==kind)return fail()
   return q.targetKind==='INVOICE'?postInvoice(tx,actor,scope,q):postPartySettlement(tx,actor,scope,q)
  },options)}catch(e){return accountingFailure(e)}
 },
 async reverse(ctx:RpcContext,q:PartySettlementReverse){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase()
  const p=await db.payment.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.paymentId,sourceDocumentType:PARTY_SETTLEMENT_SOURCE},select:{direction:true,internalNotes:true,partyAccountId:true}})
  if(!p)throw new RpcFault('INVALID_REQUEST')
  if(settlementSnapshot(p).targetKind==='RETURN'){if(!p.partyAccountId)throw new RpcFault('INVALID_REQUEST');await authorizeReturnRefund(ctx,q,actor,await accountTypeFor(actor,q,p.partyAccountId))}
  await authorizeWrite(ctx,q,actor,p.direction==='RECEIPT'?'DISBURSEMENT':'RECEIPT',true)
  try{return await db.$transaction(async tx=>reversePartySettlement(tx,actor,await requireScope(tx,actor,q,true),q),options)}catch(e){return accountingFailure(e)}
 },
 async receipt(ctx:RpcContext,q:PaymentBranchScope&{paymentId:string}){
  const actor=await authorizePartySettlementRead(ctx,q),db=await connectDatabase()
  return db.$transaction(async tx=>{
   const scope=await requireScope(tx,actor,q)
   const p=await tx.payment.findFirst({where:{...scope,id:q.paymentId,status:'POSTED'},include:partyProofInclude})
   if(!p||!p.partyAccountId)throw new RpcFault('INVALID_REQUEST')
   if(p.sourceDocumentType!==PARTY_SETTLEMENT_SOURCE||settlementSnapshot(p).targetKind==='RETURN')await authorizeInvoiceRead(ctx,q,actor,(await readSettlementAccount(tx,scope,p.partyAccountId)).account.accountType)
   return readPaymentReceipt(tx,actor,scope,p)
  },options)
 }
}
