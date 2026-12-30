import { ledgerSupportsCurrency,purchaseFxFields,PURCHASE_CARRY_SOURCE } from '../purchasing/purchasing.exchange-rate.service'
// src/main/modules/purchase-returns/purchase-returns.credit.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPurchaseReturnCreditReadinessRequest, isPostPurchaseReturnCreditRequest } from '../../../shared/contracts/purchase-return-credit-readiness'
import type { PurchaseReturnCreditReadinessRequest, PurchaseReturnCreditReadinessResult, PostPurchaseReturnCreditRequest, PurchaseReturnCreditBlocker } from '../../../shared/contracts/purchase-return-credit-readiness'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from './purchase-returns.permission-definitions'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice, accountingFailure } from '../accounting/accounting.access'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from '../purchasing/purchasing.orders.eligibility'
import { assertLocalReturnOwner } from './purchase-returns.posting.workflow'
import { PurchaseStageFault } from '../purchasing/purchasing.policies'
import { findVerifiedPurchaseInvoiceJournal } from '../purchasing/purchasing.invoices.integrity'
import { appendPurchasingDocumentAudit } from '../purchasing/purchasing.documents.audit'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'
import { creditHash, returnCreditEntries, returnCreditJournalHash, verifyReturnCreditSource, inspectReturnCreditEvidence, verifyReturnCreditJournal, findReturnCreditJournals } from './purchase-returns.credit.ledger'
import type { ReturnDocument, CreditJournal } from './purchase-returns.credit.ledger'
import { resolveReturnVarianceAccount,isReturnVarianceAccount,type ReturnVarianceKind } from './purchase-returns.credit.accounts'
import type { PostedReturnStockEvidence } from './purchase-returns.credit.integrity'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'

type Tx=Prisma.TransactionClient
const fail=():never=>{throw new RpcFault('CONFLICT')}
async function authorize(context:RpcContext,q:PurchaseReturnCreditReadinessRequest,post:boolean):Promise<PurchaseReturnActor> {
  const actor=await authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.VIEW,q.legalEntityId,q.branchId)
  const others=await Promise.all([authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,q.legalEntityId,q.branchId),
    ...(post?[authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.LOCAL,q.legalEntityId,q.branchId),authorizeAccounting(context,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,q.legalEntityId)]:[])])
  if(others.some(a=>a.tenantId!==actor.tenantId||a.membershipId!==actor.membershipId||a.userId!==actor.userId||a.sessionId!==actor.sessionId||a.deviceId!==actor.deviceId))throw new RpcFault('ACCESS_DENIED')
  return actor
}
async function sensitive(context:RpcContext):Promise<boolean>{try{await authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW);return true}catch(e:unknown){if(e instanceof RpcFault&&e.code==='ACCESS_DENIED')return false;throw e}}
async function plan(tx:Tx,actor:PurchaseReturnActor,document:ReturnDocument,original:CreditJournal,
  now:Date,stock:PostedReturnStockEvidence,provisionVariance:boolean){
  const scope={tenantId:actor.tenantId,legalEntityId:document.legalEntityId}
  const nominal=returnCreditEntries(document,original)
  if(!nominal||document.returnDate>now||(stock.currencyCode!==null&&stock.currencyCode!==original.baseCurrencyCode))return null
  const difference=stock.totalCostMinor===null?0n:stock.totalCostMinor-nominal[1].baseCredit
  const kind:ReturnVarianceKind|null=difference===0n?null:difference>0n?'LOSS':'GAIN'
  const variance=kind?await resolveReturnVarianceAccount(tx,actor,document.legalEntityId,kind,now,provisionVariance):null
  if(kind&&!variance)return null
  const entries=returnCreditEntries(document,original,stock.totalCostMinor??undefined,variance?.id)
  if(!entries)return null
  const [settings,currency,periods,accounts,payable]=await Promise.all([
    tx.legalEntitySettings.findFirst({where:scope,select:{functionalCurrencyCode:true}}),
    tx.currency.findFirst({where:{code:entries[0].currencyCode,status:'ACTIVE'},select:{minorUnits:true}}),
    tx.accountingPeriod.findMany({where:{...scope,status:'OPEN',startsAt:{lte:now},endsAt:{gt:now}},take:2}),
    tx.ledgerAccount.findMany({where:{...scope,id:{in:entries.map(e=>e.ledgerAccountId)}},take:4}),
    tx.partyAccount.findFirst({where:{...scope,id:entries[0].partyAccountId??'',partyId:document.supplierPartyId,ledgerAccountId:entries[0].ledgerAccountId,currencyCode:entries[0].currencyCode,accountType:'PAYABLE',status:'ACTIVE',archivedAt:null,suspendedAt:null,closedAt:null,requireCreditApproval:false}})
  ])
  const period=periods[0]
  if(settings?.functionalCurrencyCode!==original.baseCurrencyCode||!currency||currency.minorUnits<0||currency.minorUnits>6||!payable||periods.length!==1||!period||period.type!=='REGULAR'||!period.allowAutomaticPosting||period.baseCurrencyCode!==original.baseCurrencyCode||!period.openedAt||!period.openedById||period.openedAt>now||period.postedEntryCount<0n||period.expectedEntryCount<period.postedEntryCount||period.expectedEntryCount>=MAX_ACCOUNTING_MINOR||
    !await tx.fiscalYear.findFirst({where:{...scope,id:period.fiscalYearId,status:'OPEN',startsAt:{lte:period.startsAt},endsAt:{gte:period.endsAt}},select:{id:true}}))return null
  if(accounts.length!==entries.length||entries.some(e=>{const a=accounts.find(x=>x.id===e.ledgerAccountId);return !a||a.status!=='ACTIVE'||!!a.archivedAt||!a.isPostable||!a.allowAutomaticPosting||a.isCashAccount||a.isBankAccount||a.requiresBankReconciliation||!ledgerSupportsCurrency(a,e.currencyCode,original.baseCurrencyCode)||
    (e.key==='PAYABLE'?(a.type!=='LIABILITY'||a.normalBalance!=='CREDIT'||a.isTaxAccount):
      e.key==='RETURN_COST_LOSS'||e.key==='RETURN_COST_GAIN'?!isReturnVarianceAccount(a,e.key==='RETURN_COST_LOSS'?'LOSS':'GAIN',true):
      (a.type!=='ASSET'||a.normalBalance!=='DEBIT'||a.requiresPartyAccount||a.isTaxAccount!==(e.key==='RECOVERABLE_TAX')))}))return null
  const {readPartyFinancialAccounts}=await import('../parties/parties.financial-account.service')
  const balance=(await readPartyFinancialAccounts(tx,{...scope,branchId:document.branchId},[document.supplierPartyId])).get(document.supplierPartyId)?.find(a=>a.id===payable.id)
  if(!balance||BigInt(balance.balanceMinor)-entries[0].debit<0n&&!accounts.find(a=>a.id===payable.ledgerAccountId)?.allowNegativeBalance)return null
  const fingerprint=creditHash(['return-credit-v1',actor.tenantId,actor.userId,actor.membershipId,actor.deviceId,document.id,document.version,document.approvalReference,original.id,original.postingHash,period.id,period.version,payable.id,payable.version,
    entries.map(e=>[e.key,e.ledgerAccountId,accounts.find(a=>a.id===e.ledgerAccountId)?.version,e.partyAccountId,e.debit.toString(),e.credit.toString()]),...(stock.costDigest?[stock.costDigest]:[])])
  return {scope,period,accounts,payable,entries,fingerprint,minorUnits:currency.minorUnits}
}
async function inspect(tx:Tx,actor:PurchaseReturnActor,q:PurchaseReturnCreditReadinessRequest,mayPost:boolean,readSensitive:boolean,provisionVariance=false){
  await verifyPurchaseOrderScope(tx,actor,q.legalEntityId,q.branchId)
  const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
  const document=await tx.purchaseReturn.findFirst({where:{...scope,id:q.returnId},include:{lines:{take:101}}})
  if(!document)throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx,actor,document.supplierPartyId,readSensitive)
  const evidence = await inspectReturnCreditEvidence(tx, document)
  const invoice = evidence.source.invoice
  const sourceInvoicePosted = !!invoice && invoice.status === 'POSTED' && !!invoice.postedAt
  const original = invoice && evidence.source.sourceInvoiceValid
    ? await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice) : null
  const stockPostingVerified = evidence.stockPostingVerified
  const blockers:PurchaseReturnCreditBlocker[]=[]
  if(document.status!=='POSTED')blockers.push('RETURN_NOT_POSTED')
  if(!sourceInvoicePosted)blockers.push('SOURCE_INVOICE_NOT_POSTED')
  if(!original)blockers.push('SOURCE_INVOICE_JOURNAL_UNVERIFIED')
  if(!stockPostingVerified)blockers.push('RETURN_STOCK_LEDGER_MISMATCH')
  const sourceValid=!!original&&evidence.sourceValid
  if(!sourceValid&&document.status==='POSTED')blockers.push('RETURN_EVIDENCE_INVALID')
  const totals=purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
  const currency=totals.length===1?await tx.currency.findFirst({where:{code:totals[0].currencyCode},select:{minorUnits:true}}):null
  const existing=await findReturnCreditJournals(tx,document)
  const applied=sourceValid&&!!original&&existing.length===1&&await verifyReturnCreditJournal(tx,document,original,existing[0])
  if(existing.length&&!applied)blockers.push('EXISTING_CREDIT_INVALID')
  let prepared:Awaited<ReturnType<typeof plan>>=null
  if(!existing.length&&sourceValid&&original&&blockers.length===0){
    const local=document.approvalReference?.startsWith('LOCAL_OWNER_RETURN:')===true
    let eligible=mayPost && (local?document.approvedById===actor.userId:document.postedById===actor.userId)
    if(eligible&&local){
      try{await assertLocalReturnOwner(tx,actor,document)}
      catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')eligible=false;else throw error}
    }
    if(!eligible)blockers.push('ACCESS_DENIED')
    else{
      await requireAccountingDevice(tx,actor,q.legalEntityId,q.branchId)
      const movementIds=await tx.stockMovement.findMany({where:{...scope,purchaseReturnId:document.id},select:{id:true},take:101})
      if(movementIds.length!==document.lines.length||await tx.journalEntry.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,OR:[{stockMovementId:{in:movementIds.map(m=>m.id)}},{sourceType:'STOCK_MOVEMENT',sourceDocumentId:{in:movementIds.map(m=>m.id)}}]},select:{id:true}}))blockers.push('EXISTING_CREDIT_INVALID')
      else {
        const previous=await tx.purchaseReturn.findMany({where:{...scope,originalPurchaseInvoiceId:document.originalPurchaseInvoiceId,id:{not:document.id},status:'POSTED'},include:{lines:{take:101}},take:101})
        let priorAmount=0n,priorBase=0n,priorValid=previous.length<=100
        const originalPayable=original.lines.find(l=>l.lineKey==='PAYABLE')
        for(const row of previous){
          if(!priorValid)break
          const credit=await findReturnCreditJournals(tx,row)
          if(credit.length===0)continue
          if(credit.length!==1||!await verifyReturnCreditSource(tx,row)||!await verifyReturnCreditJournal(tx,row,original,credit[0])){priorValid=false;break}
          const payable=credit[0].lines.find(l=>l.lineKey==='PAYABLE')
          if(!payable||!originalPayable){priorValid=false;break}
          priorAmount+=payable.debitMinor
          priorBase+=payable.baseDebitMinor
          if(priorAmount>originalPayable.creditMinor||priorBase>original.baseDebitMinor){priorValid=false;break}
        }
        if(!priorValid||!originalPayable||totals.length!==1||priorAmount+BigInt(totals[0].totalMinor)>originalPayable.creditMinor||priorBase+(returnCreditEntries(document,original)?.[0].baseDebit??original.baseDebitMinor)>original.baseDebitMinor)blockers.push('EXISTING_CREDIT_INVALID')
        else {prepared=evidence.stockEvidence?await plan(tx,actor,document,original,new Date(),evidence.stockEvidence,provisionVariance):null;if(!prepared)blockers.push('ACCOUNTING_NOT_READY')}
      }
    }
  }
  const view:PurchaseReturnCreditReadinessResult={returnId:document.id,version:document.version,status:document.status,originalPurchaseInvoiceId:document.originalPurchaseInvoiceId,sourceInvoicePosted,stockPostingVerified,
    financialPostingEnabled:!!prepared&&!blockers.length,creditApplied:applied,currencies:totals.map(t=>({currencyCode:t.currencyCode,returnTotalMinor:t.totalMinor,supplierPayableAccountReady:!!prepared||applied,sourceInvoiceJournalVerified:!!original})),blockers,
    ...(prepared?{fingerprint:prepared.fingerprint}:{}),...(applied?{journalCode:existing[0].entryCode}:{}),...(currency&&currency.minorUnits>=0&&currency.minorUnits<=6?{minorUnits:currency.minorUnits}:{})}
  return {document,original,existing,prepared,view}
}
export async function postReturnCreditInTransaction(tx:Tx,actor:PurchaseReturnActor,q:PostPurchaseReturnCreditRequest,readSensitive:boolean):Promise<PurchaseReturnCreditReadinessResult>{
  if(!isPostPurchaseReturnCreditRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  const state=await inspect(tx,actor,q,true,readSensitive), {document,original,prepared:p}=state
  if(document.version!==q.version) return fail()
  if(state.view.creditApplied){if(state.existing[0].calculationHash!==q.fingerprint)return fail();return state.view}
  if(!original||!p||!state.view.financialPostingEnabled||p.fingerprint!==q.fingerprint)return fail()
  const now=new Date()
  if(now<p.period.startsAt||now>=p.period.endsAt)return fail()
  const rows=await tx.$queryRaw<{maximum:string}[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(entryCode,5) AS INTEGER)),0) AS TEXT) AS maximum FROM JournalEntry WHERE tenantId=${p.scope.tenantId} AND legalEntityId=${p.scope.legalEntityId} AND entryCode GLOB 'PRJ-*' AND length(substr(entryCode,5)) BETWEEN 1 AND 12 AND substr(entryCode,5) NOT GLOB '*[^0-9]*'`)
  const max=rows[0]?.maximum
  if(typeof max!=='string'||!/^\d{1,12}$/.test(max)||BigInt(max)>=999999999999n)return fail()
  const entryCode=`PRJ-${(BigInt(max)+1n).toString().padStart(6,'0')}`, amount=p.entries.reduce((sum,e)=>sum+e.baseDebit,0n), branch={...p.scope,branchId:document.branchId}
  const fields={createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  const journal=await tx.journalEntry.create({data:{...branch,...fields,accountingPeriodId:p.period.id,baseCurrencyCode:original.baseCurrencyCode,entryCode,type:'AUTOMATIC',status:'POSTED',sourceType:'PURCHASE_RETURN',purchaseReturnId:document.id,sourceDocumentId:document.id,sourceDocumentNumber:document.returnCode,sourceAggregateVersion:document.version,description:document.returnCode,accountingDate:now,documentDate:document.returnDate,effectiveAt:now,baseDebitMinor:amount,baseCreditMinor:amount,lineCount:p.entries.length,postedLineCount:p.entries.length,
    sourceCurrencyTotalsSnapshot:purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot).map(t=>({...t})),isSystemGenerated:true,requiresApproval:true,calculationHash:q.fingerprint,idempotencyKey:`purchase-return-credit:${document.id}`,approvedAt:now,approvedById:actor.userId,approvalReference:`${document.approvalReference?.startsWith('LOCAL_OWNER_RETURN:')?'LOCAL_OWNER_RETURN_CREDIT':'ONLINE_RETURN_CREDIT'}:${q.fingerprint}`,postedAt:now,postedById:actor.userId}})
  const inserted=await tx.journalLine.createMany({data:p.entries.map((e,i)=>{const a=p.accounts.find(x=>x.id===e.ledgerAccountId);if(!a)return fail();return {...p.scope,journalEntryId:journal.id,ledgerAccountId:a.id,partyAccountId:e.partyAccountId,currencyCode:e.currencyCode,...(e.fx?purchaseFxFields(e.fx,PURCHASE_CARRY_SOURCE):{}),lineKey:e.key,lineNumber:i+1,source:'SYSTEM' as const,debitMinor:e.debit,creditMinor:e.credit,baseDebitMinor:e.baseDebit,baseCreditMinor:e.baseCredit,accountCodeSnapshot:a.code,accountNameSnapshot:a.name,accountTypeSnapshot:a.type,normalBalanceSnapshot:a.normalBalance,partyAccountCodeSnapshot:e.partyAccountId?p.payable.accountCode:null,sourceDocumentType:'PURCHASE_RETURN',sourceDocumentId:document.id,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}})})
  if(inserted.count!==p.entries.length)return fail()
  for(const a of p.accounts){if((await tx.ledgerAccount.updateMany({where:{...p.scope,id:a.id,version:a.version,status:'ACTIVE',allowAutomaticPosting:true},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()}
  if((await tx.accountingPeriod.updateMany({where:{...p.scope,id:p.period.id,version:p.period.version,status:'OPEN',allowAutomaticPosting:true},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalEntryId:journal.id,lastJournalPostedAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  if((await tx.partyAccount.updateMany({where:{...p.scope,id:p.payable.id,version:p.payable.version,status:'ACTIVE'},data:{lastActivityAt:now,updatedById:actor.userId,version:{increment:1}}})).count!==1)return fail()
  const proof=await tx.journalEntry.findFirst({where:{...branch,id:journal.id},include:{lines:{take:101}}})
  if(!proof)return fail()
  const postingHash=returnCreditJournalHash(document,original,proof)
  if((await tx.journalEntry.updateMany({where:{...branch,id:journal.id,status:'POSTED',postingHash:null},data:{postingHash}})).count!==1)return fail()
  await appendPurchasingDocumentAudit(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,resourceType:'JOURNAL_ENTRY',actionCode:'PURCHASE_RETURN_CREDIT_POST',before:null,after:{id:journal.id,status:'POSTED',version:1},changedFields:['status','baseDebitMinor','baseCreditMinor'],lineFingerprint:postingHash,financialPosting:true})
  const final=await inspect(tx,actor,q,true,readSensitive)
  if(!final.view.creditApplied)return fail()
  return final.view
}
/** Called only after stock posting in the same transaction, under the full local owner permissions. */
export async function completePurchaseReturnCredit(tx:Tx,actor:PurchaseReturnActor,q:PurchaseReturnCreditReadinessRequest,readSensitive:boolean){
 const state=await inspect(tx,actor,q,true,readSensitive,true)
 if(state.view.creditApplied)return state.view
 if(!state.view.financialPostingEnabled||!state.view.fingerprint)
   throw new PurchaseStageFault(state.view.blockers.includes('ACCESS_DENIED')?'ACCESS_DENIED':'CONFLICT',
     'RETURN_CREDIT_'+(state.view.blockers.join('_')||'NOT_READY'))
 return postReturnCreditInTransaction(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,returnId:q.returnId,version:state.view.version,fingerprint:state.view.fingerprint,confirmed:true},readSensitive)
}
export const purchaseReturnCreditService={
  async checkReadiness(context:RpcContext,q:PurchaseReturnCreditReadinessRequest):Promise<PurchaseReturnCreditReadinessResult>{
    if(!isPurchaseReturnCreditReadinessRequest(q))throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorize(context,q,false),readSensitive=await sensitive(context),db=await connectDatabase()
    let mayPost=false
    try{await authorize(context,q,true);mayPost=true}catch(e:unknown){if(!(e instanceof RpcFault&&e.code==='ACCESS_DENIED'))throw e}
    try{return await db.$transaction(async tx=>(await inspect(tx,actor,q,mayPost,readSensitive)).view,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000})}catch(e:unknown){return accountingFailure(e)}
  },
  async post(context:RpcContext,q:PostPurchaseReturnCreditRequest):Promise<PurchaseReturnCreditReadinessResult>{
    if(!isPostPurchaseReturnCreditRequest(q))throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorize(context,q,true),readSensitive=await sensitive(context),db=await connectDatabase()
    try{return await db.$transaction(async tx=>{await requireAccountingDevice(tx,actor,q.legalEntityId,q.branchId);return postReturnCreditInTransaction(tx,actor,q,readSensitive)},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000})}catch(e:unknown){return accountingFailure(e)}
  }
}
