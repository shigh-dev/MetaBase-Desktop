import { readPurchaseFx,convertPurchaseMinor,purchaseFxFields,purchaseFxProof,journalPurchaseFx,ledgerSupportsCurrency,PURCHASE_FX_SOURCE } from './purchasing.exchange-rate.service'
// src/main/modules/purchasing/purchasing.cash-funding.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import type { LedgerAccount } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { authorize, requireScope, loadInvoice, configuration,canExtendPurchaseCash } from './purchasing.settlement.service'
import { audit } from './purchasing.invoices.accounting-setup'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'
import { isPurchaseCashFundingPreviewRequest, isPurchaseCashFundingRequest } from '../../../shared/contracts/purchase-settlement'
import type { PurchaseCashFundingPreviewRequest, PurchaseCashFundingRequest, PurchaseCashFundingPreview, PurchaseCashFundingResult } from '../../../shared/contracts/purchase-settlement'

type Tx = Prisma.TransactionClient
const code = 'PUR-CAPITAL'
const name = 'Owner cash contributions'
const sourceKey = 'METABASE:OWNER_CASH_CONTRIBUTION_V1'
const include = { lines: { orderBy: { lineNumber: 'asc' }, take: 3 } } as const
type FundingJournal = Prisma.JournalEntryGetPayload<{ include: typeof include }>
const fail = (): never => { throw new RpcFault('CONFLICT') }
const hash = (value: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const scopeOf = (actor: PurchasingActor,q: PurchaseCashFundingPreviewRequest) => ({tenantId:actor.tenantId,legalEntityId:q.legalEntityId})
function fields(q: PurchaseCashFundingPreviewRequest): PurchaseCashFundingPreviewRequest {
  return {legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:q.invoiceId,amountMinor:q.amountMinor,reference:q.reference}
}
function referenceKey(q: PurchaseCashFundingPreviewRequest): string {
  return hash([sourceKey,q.reference.toUpperCase().normalize('NFKC')])
}
function requestHash(actor: PurchasingActor,q: PurchaseCashFundingRequest): string {
  return hash([sourceKey,actor.tenantId,actor.userId,actor.membershipId,actor.deviceId,q.legalEntityId,q.branchId,q.invoiceId,q.amountMinor,q.reference,q.fingerprint,q.idempotencyKey])
}
async function authority(context: RpcContext,q: PurchaseCashFundingPreviewRequest): Promise<PurchasingActor> {
  const actor = await authorize(context,q)
  const others = await Promise.all([
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,q.legalEntityId),
    authorizeAccounting(context,ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE,q.legalEntityId)
  ])
  if (others.some(a=>a.tenantId!==actor.tenantId || a.userId!==actor.userId || a.membershipId!==actor.membershipId || a.deviceId!==actor.deviceId || a.sessionId!==actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
  return actor
}
function validCapital(a: LedgerAccount,currency: string): boolean {
  return a.code===code && a.sourceKey===sourceKey && a.type==='EQUITY' && a.normalBalance==='CREDIT' &&
    a.status==='ACTIVE' && a.archivedAt===null && a.isPostable && a.allowAutomaticPosting && !a.isControlAccount &&
    !a.requiresPartyAccount && !a.isCashAccount && !a.isBankAccount && !a.isTaxAccount && !a.requiresBankReconciliation &&
    (a.currencyPolicy==='BASE_ONLY' || (a.currencyPolicy==='SPECIFIC_CURRENCY' && a.currencyCode===currency))
}
async function plan(tx: Tx,actor: PurchasingActor,q: PurchaseCashFundingPreviewRequest,now: Date) {
  const s = await loadInvoice(tx,actor,q)
  const c = await configuration(tx,s,now,false)
  if (c.blocker!==null || s.outstanding<=0n) return fail()
  const fx=await readPurchaseFx(tx,s.scope,s.currencyCode,now)
  const baseAmount=convertPurchaseMinor(BigInt(q.amountMinor),fx)
  if(baseAmount<=0n||c.bookAvailable+baseAmount>MAX)return fail()
  const after = c.available+BigInt(q.amountMinor)
  if (after>MAX) return fail()
  const scope = scopeOf(actor,q)
  const capital = await tx.ledgerAccount.findFirst({where:{...scope,code}})
  if (capital ? !validCapital(capital,s.baseCurrencyCode) : await tx.ledgerAccount.count({where:{...scope,type:'EQUITY',status:{not:'ARCHIVED'}}})) return fail()
  const reference = referenceKey(q)
  if (await tx.journalEntry.count({where:{...scope,sourceType:'OTHER',sourceDocumentId:reference,postingPurpose:'OWNER_CASH_CONTRIBUTION'}})) return fail()
  const fingerprint = hash([sourceKey,actor.tenantId,actor.userId,actor.membershipId,actor.deviceId,q.legalEntityId,q.branchId,q.invoiceId,q.amountMinor,q.reference,
    c.fingerprint,capital?.id??null,capital?.version??null,code,...(fx.reference?[fx.reference,fx.numerator.toString(),fx.denominator.toString(),baseAmount.toString()]:[])])
  const preview: PurchaseCashFundingPreview = {...fields(q),currencyCode:s.currencyCode,minorUnits:s.minorUnits,cashAccountCode:c.cash.code,cashAccountName:c.cash.name,
    capitalAccountCode:code,createCapitalAccount:!capital,cashBeforeMinor:c.available.toString(),cashAfterMinor:after.toString(),fingerprint}
  return {s,c,capital,preview,reference,fx,baseAmount}
}
function proof(j: FundingJournal): string {
  return hash([sourceKey,j.id,j.tenantId,j.legalEntityId,j.branchId,j.entryCode,j.accountingPeriodId,j.baseCurrencyCode,j.sourceDocumentId,j.referenceNumber,
    j.calculationHash,j.approvalReference,j.idempotencyKey,j.postedById,j.postedAt?.toISOString(),j.baseDebitMinor.toString(),j.baseCreditMinor.toString(),
    j.lines.map(l=>[l.id,l.lineNumber,l.lineKey,l.ledgerAccountId,l.currencyCode,l.source,l.sourceDocumentType,l.sourceDocumentId,l.accountCodeSnapshot,l.accountTypeSnapshot,l.normalBalanceSnapshot,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),...(l.currencyCode!==j.baseCurrencyCode?purchaseFxProof(l):[])])])
}
async function checkedResult(tx: Tx,actor: PurchasingActor,q: PurchaseCashFundingRequest,j: FundingJournal): Promise<PurchaseCashFundingResult> {
  const amount=BigInt(q.amountMinor), dr=j.lines[0], cr=j.lines[1]
  const fx=dr?journalPurchaseFx(dr,j.baseCurrencyCode):null
  if(!dr||!fx||dr.currencyCode!==j.baseCurrencyCode&&dr.fxRateSource!==PURCHASE_FX_SOURCE)return fail()
  const baseAmount=convertPurchaseMinor(amount,fx)
  if (j.tenantId!==actor.tenantId || j.legalEntityId!==q.legalEntityId || j.branchId!==q.branchId || j.createdById!==actor.userId || j.originDeviceId!==actor.deviceId ||
    j.status!=='POSTED' || j.type!=='AUTOMATIC' || j.sourceType!=='OTHER' || j.postingPurpose!=='OWNER_CASH_CONTRIBUTION' || j.sourceDocumentId!==referenceKey(q) ||
    j.referenceNumber!==q.reference || j.idempotencyKey!==`purchase-cash-funding:${q.idempotencyKey}` || j.calculationHash!==requestHash(actor,q) ||
    j.approvalReference!==`LOCAL_OWNER_CAPITAL:${q.fingerprint}` || j.postedById!==actor.userId || j.approvedById!==actor.userId || !j.postedAt || !j.approvedAt || j.reversedAt ||
    j.baseDebitMinor!==baseAmount || j.baseCreditMinor!==baseAmount || j.lineCount!==2 || j.postedLineCount!==2 || j.lines.length!==2 || !dr || !cr ||
    dr.lineNumber!==1 || cr.lineNumber!==2 || dr.lineKey!=='CASH' || cr.lineKey!=='CAPITAL' || dr.ledgerAccountId===cr.ledgerAccountId ||
    dr.accountTypeSnapshot!=='ASSET' || cr.accountTypeSnapshot!=='EQUITY' || cr.accountCodeSnapshot!==code || dr.normalBalanceSnapshot!=='DEBIT' || cr.normalBalanceSnapshot!=='CREDIT' ||
    dr.debitMinor!==amount || dr.creditMinor!==0n || dr.baseDebitMinor!==baseAmount || dr.baseCreditMinor!==0n || cr.debitMinor!==0n || cr.creditMinor!==baseAmount || cr.currencyCode!==j.baseCurrencyCode || !journalPurchaseFx(cr,j.baseCurrencyCode)||cr.baseCreditMinor!==baseAmount||cr.baseDebitMinor!==0n||
    j.lines.some(l=>l.source!=='SYSTEM' || l.sourceDocumentType!=='OWNER_CASH_CONTRIBUTION' || l.sourceDocumentId!==j.sourceDocumentId || l.partyAccountId!==null) ||
    !/^PCF-\d{6,12}$/.test(j.entryCode) || j.postingHash!==proof(j)) return fail()
  const afterHash=createHash('sha256').update(JSON.stringify({lineFingerprint:j.postingHash,status:'POSTED',version:1})).digest('hex')
  if (await tx.auditEvent.count({where:{...scopeOf(actor,q),branchId:q.branchId,resourceType:'JOURNAL_ENTRY',resourceId:j.id,actionCode:'PURCHASE_CASH_FUNDING_POST',outcome:'SUCCESS',actorUserId:actor.userId,isFinancialEvent:true,afterStateHash:afterHash,resourceVersionAfter:1}})!==1) return fail()
  return {...fields(q),currencyCode:dr.currencyCode,journalId:j.id,journalCode:j.entryCode,idempotencyKey:q.idempotencyKey}
}
export async function postCashFundingInTransaction(tx: Tx,actor: PurchasingActor,q: PurchaseCashFundingRequest): Promise<PurchaseCashFundingResult> {
  if (!isPurchaseCashFundingRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
  await requireScope(tx,actor,q)
  const scope=scopeOf(actor,q), branch={...scope,branchId:q.branchId}
  const existing=await tx.journalEntry.findFirst({where:{...scope,idempotencyKey:`purchase-cash-funding:${q.idempotencyKey}`},include})
  if (existing) return checkedResult(tx,actor,q,existing)
  const now=new Date(), {s,c,capital,preview,reference,fx,baseAmount}=await plan(tx,actor,q,now)
  if (q.fingerprint!==preview.fingerprint) return fail()
  const actorFields={createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  let cash=c.cash
  if(!ledgerSupportsCurrency(cash,s.currencyCode,s.baseCurrencyCode)){
    if(!canExtendPurchaseCash(cash))return fail()
    const changed=await tx.ledgerAccount.updateMany({where:{...scope,id:cash.id,version:cash.version,currencyPolicy:'BASE_ONLY'},data:{currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:{increment:1}}})
    if(changed.count!==1)return fail()
    await audit(tx,actor,q.legalEntityId,'LEDGER_ACCOUNT',cash.id,{currencyPolicy:'BASE_ONLY'},{currencyPolicy:'MULTI_CURRENCY'},cash.version,cash.version+1)
    const current=await tx.ledgerAccount.findFirst({where:{...scope,id:cash.id}})
    if(!current)return fail()
    cash=current
  }
  const equity=capital??await tx.ledgerAccount.create({data:{...scope,...actorFields,code,name,normalizedName:name.toLowerCase(),sourceKey,type:'EQUITY',normalBalance:'CREDIT',currencyPolicy:'BASE_ONLY',status:'ACTIVE',activatedAt:now,isPostable:true,allowManualPosting:false,allowAutomaticPosting:true,requiresPartyAccount:false}})
  if (!capital) await audit(tx,actor,q.legalEntityId,'LEDGER_ACCOUNT',equity.id,null,{code:equity.code,status:equity.status,type:equity.type,sourceKey},null,equity.version)
  const rows=await tx.$queryRaw<{maximum:string}[]>(Prisma.sql`SELECT CAST(COALESCE(MAX(CAST(substr(entryCode,5) AS INTEGER)),0) AS TEXT) AS maximum FROM JournalEntry WHERE tenantId=${scope.tenantId} AND legalEntityId=${scope.legalEntityId} AND entryCode GLOB 'PCF-*' AND length(substr(entryCode,5)) BETWEEN 1 AND 12 AND substr(entryCode,5) NOT GLOB '*[^0-9]*'`)
  const max=rows[0]?.maximum
  if (typeof max!=='string' || !/^\d{1,12}$/.test(max) || BigInt(max)>=999999999999n) return fail()
  const entryCode=`PCF-${(BigInt(max)+1n).toString().padStart(6,'0')}`, amount=BigInt(q.amountMinor), currencyCode=s.currencyCode
  const j=await tx.journalEntry.create({data:{...branch,...actorFields,accountingPeriodId:c.period.id,baseCurrencyCode:s.baseCurrencyCode,entryCode,type:'AUTOMATIC',status:'POSTED',sourceType:'OTHER',postingPurpose:'OWNER_CASH_CONTRIBUTION',sourceDocumentId:reference,
    description:'Owner cash contribution',referenceNumber:q.reference,accountingDate:now,documentDate:now,effectiveAt:now,baseDebitMinor:baseAmount,baseCreditMinor:baseAmount,lineCount:2,postedLineCount:2,
    sourceCurrencyTotalsSnapshot:[{currencyCode,totalMinor:q.amountMinor}],isSystemGenerated:true,requiresApproval:true,calculationHash:requestHash(actor,q),idempotencyKey:`purchase-cash-funding:${q.idempotencyKey}`,
    approvedAt:now,approvedById:actor.userId,approvalReference:`LOCAL_OWNER_CAPITAL:${q.fingerprint}`,postedAt:now,postedById:actor.userId}})
  const entries: readonly {ledger:LedgerAccount;key:string;debit:bigint;credit:bigint}[]=[{ledger:cash,key:'CASH',debit:amount,credit:0n},{ledger:equity,key:'CAPITAL',debit:0n,credit:baseAmount}]
  const inserted=await tx.journalLine.createMany({data:entries.map((e,i)=>({...scope,journalEntryId:j.id,ledgerAccountId:e.ledger.id,currencyCode:e.key==='CASH'?currencyCode:s.baseCurrencyCode,...(e.key==='CASH'?purchaseFxFields(fx):{}),lineKey:e.key,lineNumber:i+1,source:'SYSTEM' as const,
    debitMinor:e.debit,creditMinor:e.credit,baseDebitMinor:e.key==='CASH'?baseAmount:0n,baseCreditMinor:e.key==='CAPITAL'?baseAmount:0n,accountCodeSnapshot:e.ledger.code,accountNameSnapshot:e.ledger.name,accountTypeSnapshot:e.ledger.type,normalBalanceSnapshot:e.ledger.normalBalance,
    sourceDocumentType:'OWNER_CASH_CONTRIBUTION',sourceDocumentId:reference,isSystemGenerated:true,createdById:actor.userId,originDeviceId:actor.deviceId}))})
  if (inserted.count!==2) return fail()
  for (const e of entries) {
    const changed=await tx.ledgerAccount.updateMany({where:{...scope,id:e.ledger.id,version:e.ledger.version,status:'ACTIVE',allowAutomaticPosting:true},data:{lastPostedAt:now,updatedById:actor.userId,version:{increment:1}}})
    if (changed.count!==1) return fail()
  }
  const changed=await tx.accountingPeriod.updateMany({where:{...scope,id:c.period.id,version:c.period.version,status:'OPEN',allowAutomaticPosting:true},data:{expectedEntryCount:{increment:1n},postedEntryCount:{increment:1n},lastJournalEntryId:j.id,lastJournalPostedAt:now,updatedById:actor.userId,version:{increment:1}}})
  if (changed.count!==1) return fail()
  const record=await tx.journalEntry.findFirst({where:{...scope,id:j.id},include})
  if (!record) return fail()
  const postingHash=proof(record)
  if ((await tx.journalEntry.updateMany({where:{...scope,id:j.id,status:'POSTED',postingHash:null},data:{postingHash}})).count!==1) return fail()
  await appendPurchasingDocumentAudit(tx,actor,{legalEntityId:q.legalEntityId,branchId:q.branchId,resourceType:'JOURNAL_ENTRY',actionCode:'PURCHASE_CASH_FUNDING_POST',before:null,after:{id:j.id,status:'POSTED',version:1},changedFields:['status','baseDebitMinor','baseCreditMinor','referenceNumber'],lineFingerprint:postingHash,financialPosting:true})
  const saved=await tx.journalEntry.findFirst({where:{...scope,id:j.id},include})
  if (!saved) return fail()
  return checkedResult(tx,actor,q,saved)
}
export const purchaseCashFundingService={
  async preview(context: RpcContext,q: PurchaseCashFundingPreviewRequest): Promise<PurchaseCashFundingPreview> {
    if (!isPurchaseCashFundingPreviewRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authority(context,q),db=await connectDatabase()
    try {return await db.$transaction(async tx=>{await requireScope(tx,actor,q);return (await plan(tx,actor,q,new Date())).preview},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000})} catch(error:unknown){return mapPurchaseInvoiceFailure(error)}
  },
  async post(context: RpcContext,q: PurchaseCashFundingRequest): Promise<PurchaseCashFundingResult> {
    if (!isPurchaseCashFundingRequest(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authority(context,q),db=await connectDatabase()
    try {return await db.$transaction(tx=>postCashFundingInTransaction(tx,actor,q),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000})} catch(error:unknown){return mapPurchaseInvoiceFailure(error)}
  }
}
