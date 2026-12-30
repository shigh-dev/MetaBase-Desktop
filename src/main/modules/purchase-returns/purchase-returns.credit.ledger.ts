import { journalPurchaseFx,splitPurchaseBase,purchaseFxProof,samePurchaseFx,purchaseLineBaseCost,PURCHASE_CARRY_SOURCE } from '../purchasing/purchasing.exchange-rate.service'
import type { PurchaseFx } from '../purchasing/purchasing.exchange-rate.service'
// src/main/modules/purchase-returns/purchase-returns.credit.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

export async function verifyOriginalInvoicePayableJournal(
  tx: Prisma.TransactionClient,
  scope: { readonly tenantId: string; readonly legalEntityId: string;
    readonly branchId: string; readonly originalPurchaseInvoiceId: string },
  currencyCode: PurchaseCurrency, payableAccountId: string | null,
  invoicedAmountMinor: bigint
): Promise<boolean> {
  if (!payableAccountId || invoicedAmountMinor < 0n) return false
  const entries = await tx.journalEntry.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, purchaseInvoiceId: scope.originalPurchaseInvoiceId,
    sourceType: 'PURCHASE_INVOICE', status: 'POSTED', postingPurpose: 'PRIMARY',
    reversedAt: null
  }, select: { id: true, postedAt: true, sourceDocumentId: true,
    sourceType: true }, take: 2 })
  if (entries.length !== 1 || !entries[0].postedAt ||
    entries[0].sourceDocumentId !== scope.originalPurchaseInvoiceId) return false
  const rows = await tx.journalLine.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    journalEntryId: entries[0].id, partyAccountId: payableAccountId,
    currencyCode
  }, select: { debitMinor: true, creditMinor: true, sourceDocumentId: true }, take: 1001 })
  if (rows.length === 0 || rows.length > 1000 || rows.some((row) =>
    row.debitMinor !== 0n || row.creditMinor < 0n ||
    row.sourceDocumentId !== null &&
    row.sourceDocumentId !== scope.originalPurchaseInvoiceId)) return false
  return rows.reduce((sum, row) => sum + row.creditMinor, 0n) === invoicedAmountMinor
}


import { createHash } from 'node:crypto'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'
import { inspectPurchaseReturnSourceEvidenceWithInvoice } from './purchase-returns.integrity.source'
import { readPostedPurchaseReturnStockEvidence, type PostedReturnStockEvidence } from './purchase-returns.credit.integrity'
import { isReturnVarianceAccount,returnVarianceKey,type ReturnVarianceKind } from './purchase-returns.credit.accounts'
import { fingerprintPurchaseReturnApproval } from './purchase-returns.lifecycle.approval'
import { fingerprintPurchaseReturnLines } from './purchase-returns.audit'
import { inspectPurchaseReturnAuditEvidence } from './purchase-returns.integrity.audit'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'

export type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>
export type CreditJournal = Prisma.JournalEntryGetPayload<{ include: { lines: true } }>
export const creditHash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
export interface CreditEntry {
  readonly key: string
  readonly ledgerAccountId: string
  readonly partyAccountId: string | null
  readonly debit: bigint
  readonly credit: bigint
  readonly baseDebit: bigint
  readonly baseCredit: bigint
  readonly currencyCode:string
  readonly fx: PurchaseFx|null
}
export function returnCreditEntries(document: ReturnDocument, original: CreditJournal, stockCost?:bigint, varianceLedgerId?:string): readonly CreditEntry[] | null {
  const totals = purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
  const total = totals[0]
  if (totals.length !== 1 || !total ||
    original.purchaseInvoiceId !== document.originalPurchaseInvoiceId || original.status !== 'POSTED' || original.reversedAt || !original.postingHash) return null
  const amount = BigInt(total.totalMinor), tax = BigInt(total.taxMinor), net = amount - tax
  const inventory = original.lines.find(l => l.lineNumber === 1), payable = original.lines.find(l => l.lineNumber === 2), taxLine = original.lines.find(l => l.lineNumber === 3)
  const fx=payable?journalPurchaseFx(payable,original.baseCurrencyCode):null
  if(!fx||!inventory||!payable?.partyAccountId||total.currencyCode!==payable.currencyCode||
    amount<=0n||amount>MAX_ACCOUNTING_MINOR||net<=0n||tax<0n||amount>payable.creditMinor)return null
  let base:ReturnType<typeof splitPurchaseBase>
  try{base=splitPurchaseBase(net,tax,0n,fx)}catch{return null}
  if(base.inventory>inventory.baseDebitMinor||base.total>payable.baseCreditMinor||
    (tax>0n&&(!taxLine||base.tax>taxLine.baseDebitMinor)))return null
  const entries: CreditEntry[] = [
    { key:'PAYABLE', ledgerAccountId:payable.ledgerAccountId, partyAccountId:payable.partyAccountId, debit:amount, credit:0n,baseDebit:base.total,baseCredit:0n,currencyCode:total.currencyCode,fx },
    { key:'INVENTORY', ledgerAccountId:inventory.ledgerAccountId, partyAccountId:null, debit:0n, credit:base.inventory,baseDebit:0n,baseCredit:base.inventory,currencyCode:original.baseCurrencyCode,fx:null }
  ]
  if (tax > 0n && taxLine) entries.push({ key:'RECOVERABLE_TAX', ledgerAccountId:taxLine.ledgerAccountId, partyAccountId:null, debit:0n, credit:base.tax,baseDebit:0n,baseCredit:base.tax,currencyCode:original.baseCurrencyCode,fx:null })
  if(stockCost!==undefined){
    if(stockCost<0n||stockCost>MAX_ACCOUNTING_MINOR)return null
    const difference=stockCost-base.inventory
    if(difference!==0n){
      if(!varianceLedgerId)return null
      if(stockCost===0n)entries.splice(1,1)
      else entries[1]={...entries[1],credit:stockCost,baseCredit:stockCost}
      const kind:ReturnVarianceKind=difference>0n?'LOSS':'GAIN'
      const debit=difference>0n?difference:0n,credit=difference<0n?-difference:0n
      entries.push({key:returnVarianceKey(kind),ledgerAccountId:varianceLedgerId,partyAccountId:null,
        debit,credit,baseDebit:debit,baseCredit:credit,currencyCode:original.baseCurrencyCode,fx:null})
    }
  }
  const debitTotal=entries.reduce((sum,e)=>sum+e.baseDebit,0n)
  const creditTotal=entries.reduce((sum,e)=>sum+e.baseCredit,0n)
  return debitTotal>0n&&debitTotal<=MAX_ACCOUNTING_MINOR&&debitTotal===creditTotal&&
    new Set(entries.map(e=>e.ledgerAccountId)).size===entries.length?entries:null
}

export async function inspectReturnCreditEvidence(tx: Prisma.TransactionClient, document: ReturnDocument) {
  const [source, stockEvidence, audit] = await Promise.all([
    inspectPurchaseReturnSourceEvidenceWithInvoice(tx, document),
    readPostedPurchaseReturnStockEvidence(tx, document),
    inspectPurchaseReturnAuditEvidence(tx, document)
  ])
  const stockPostingVerified=stockEvidence!==null
  let sourceValid = false
  if (document.status === 'POSTED' && stockEvidence && source.sourceInvoiceValid &&
    source.sourceLinesValid && source.withinOriginalQuantities && source.currencyTotalsValid &&
    audit.auditEvidencePresent && audit.auditUnique && audit.auditChainLinksConsistent) {
    sourceValid = await verifyHeaderAndCreditAudit(tx, document, stockEvidence)
  }
  return { source, stockEvidence,stockPostingVerified, audit, sourceValid }
}

export async function verifyReturnCreditSource(tx: Prisma.TransactionClient, document: ReturnDocument): Promise<boolean> {
  if (document.status !== 'POSTED' || !document.postedAt || document.voidedAt || document.cancelledAt ||
    !document.approvedAt || !document.approvedById) return false
  return (await inspectReturnCreditEvidence(tx, document)).sourceValid
}

async function verifyHeaderAndCreditAudit(tx: Prisma.TransactionClient, document: ReturnDocument,stock:PostedReturnStockEvidence): Promise<boolean> {
  if (!document.postedAt || document.voidedAt || document.cancelledAt || !document.approvedAt || !document.approvedById || !document.postedById || !document.requestedById) return false
  const local=document.approvalReference?.startsWith('LOCAL_OWNER_RETURN:')===true
  if(local){if(document.approvalReference!=='LOCAL_OWNER_RETURN:'+fingerprintPurchaseReturnApproval(document)||document.requestedById!==document.approvedById||document.postedById!==document.approvedById)return false}
  else{if(new Set([document.requestedById,document.approvedById,document.postedById]).size!==3)return false;try{await (await import('./purchase-returns.posting.workflow')).verifyAppliedApproval(tx,{tenantId:document.tenantId},document,true)}catch{return false}}
  const scope = { tenantId:document.tenantId, legalEntityId:document.legalEntityId, branchId:document.branchId }
  const approvalHash = creditHash({ fingerprint:fingerprintPurchaseReturnApproval(document), status:'APPROVED', version:document.version-1 })
  // Old audit hashes remain byte-for-byte valid. New valued movements must bind every cost.
  const stockHash = creditHash({status:'POSTED',version:document.version,lineCount:document.lines.length,
    lineFingerprint:fingerprintPurchaseReturnLines(document.lines),movementDigest:creditHash([...stock.movementIds].sort()),
    ...(stock.costDigest!==null?{costDigest:stock.costDigest}:{})})
  const approvals = await tx.auditEvent.findMany({where:{...scope,resourceType:'PURCHASE_RETURN',resourceId:document.id,actionCode:local?'PURCHASE_RETURN_CONFIRM_LOCAL':'PURCHASE_RETURN_APPLY_APPROVAL',outcome:'SUCCESS',actorUserId:document.approvedById,resourceVersionAfter:document.version-1,afterStateHash:approvalHash},select:{id:true},take:2})
  const postings = await tx.auditEvent.findMany({where:{...scope,resourceType:'PURCHASE_RETURN',resourceId:document.id,actionCode:'PURCHASE_RETURN_POST_STOCK',outcome:'SUCCESS',actorUserId:document.postedById,resourceVersionAfter:document.version,afterStateHash:stockHash},select:{id:true},take:2})
  return approvals.length===1 && postings.length===1 && stock.movementIds.length===document.lines.length
}

export function returnCreditJournalHash(document:ReturnDocument,original:CreditJournal,j:CreditJournal):string {
  return creditHash(['purchase-return-credit-v1',document.id,document.version,fingerprintPurchaseReturnApproval(document),original.id,original.postingHash,
    j.id,j.tenantId,j.legalEntityId,j.branchId,j.entryCode,j.accountingPeriodId,j.baseCurrencyCode,j.sourceDocumentId,j.sourceAggregateVersion,j.calculationHash,
    j.approvalReference,j.approvedById,j.approvedAt?.toISOString(),j.postedById,j.postedAt?.toISOString(),j.accountingDate.toISOString(),j.documentDate?.toISOString(),j.baseDebitMinor.toString(),j.baseCreditMinor.toString(),
    [...j.lines].sort((a,b)=>a.lineNumber-b.lineNumber).map(l=>[l.id,l.lineNumber,l.lineKey,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.source,l.sourceDocumentType,l.sourceDocumentId,l.accountCodeSnapshot,l.accountTypeSnapshot,l.normalBalanceSnapshot,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),...(l.currencyCode!==j.baseCurrencyCode?purchaseFxProof(l):[])])])
}

export async function verifyReturnCreditJournal(tx:Prisma.TransactionClient,document:ReturnDocument,original:CreditJournal,j:CreditJournal):Promise<boolean> {
  const nominal=returnCreditEntries(document,original)
  const stock=await readPostedPurchaseReturnStockEvidence(tx,document)
  if(!nominal||!stock||(stock.currencyCode!==null&&stock.currencyCode!==original.baseCurrencyCode)||
    !await verifyHeaderAndCreditAudit(tx,document,stock))return false
  const scope={tenantId:document.tenantId,legalEntityId:document.legalEntityId,branchId:document.branchId}
  const difference=stock.totalCostMinor===null?0n:stock.totalCostMinor-nominal[1].baseCredit
  let varianceLedgerId:string|undefined
  if(difference!==0n){
    const kind:ReturnVarianceKind=difference>0n?'LOSS':'GAIN'
    const line=j.lines.find(l=>l.lineKey===returnVarianceKey(kind))
    if(!line)return false
    const account=await tx.ledgerAccount.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,id:line.ledgerAccountId}})
    if(!account||!isReturnVarianceAccount(account,kind,false))return false
    if(line.accountTypeSnapshot!==account.type||line.normalBalanceSnapshot!==account.normalBalance||line.accountCodeSnapshot!==account.code)return false
    varianceLedgerId=account.id
  }
  const entries=returnCreditEntries(document,original,stock.totalCostMinor??undefined,varianceLedgerId)
  if(!entries)return false
  const baseTotal=entries.reduce((sum,e)=>sum+e.baseDebit,0n)
  if (j.tenantId!==scope.tenantId || j.legalEntityId!==scope.legalEntityId || j.branchId!==scope.branchId || j.status!=='POSTED' || j.type!=='AUTOMATIC' || j.sourceType!=='PURCHASE_RETURN' ||
    j.purchaseReturnId!==document.id || j.purchaseInvoiceId!==null || j.sourceDocumentId!==document.id || j.sourceDocumentNumber!==document.returnCode || j.sourceAggregateVersion!==document.version || j.postingPurpose!=='PRIMARY' || j.postingRevision!==1 ||
    j.reversedAt || j.reversedById || j.reversesJournalEntryId || j.cancelledAt || j.version!==1 || !j.isSystemGenerated || !j.requiresApproval || !j.approvedAt || !j.postedAt || j.postedById!==j.approvedById || !j.postedById ||
    j.approvedAt.getTime()!==j.postedAt.getTime() || j.accountingDate.getTime()!==j.postedAt.getTime() || j.documentDate?.getTime()!==document.returnDate.getTime() || j.baseCurrencyCode!==original.baseCurrencyCode || j.baseDebitMinor!==baseTotal || j.baseCreditMinor!==baseTotal || j.lineCount!==entries.length || j.postedLineCount!==entries.length || j.lines.length!==entries.length ||
    !j.calculationHash || !/^[a-f0-9]{64}$/.test(j.calculationHash) || j.approvalReference!==`${document.approvalReference?.startsWith('LOCAL_OWNER_RETURN:')?'LOCAL_OWNER_RETURN_CREDIT':'ONLINE_RETURN_CREDIT'}:${j.calculationHash}`||(!document.approvalReference?.startsWith('LOCAL_OWNER_RETURN:')&&j.postedById!==document.postedById) || j.idempotencyKey!==`purchase-return-credit:${document.id}` || !/^PRJ-\d{6,12}$/.test(j.entryCode)) return false
  if (!entries.every((e,i)=>{const l=j.lines.find(x=>x.lineNumber===i+1);return !!l && l.lineKey===e.key && l.ledgerAccountId===e.ledgerAccountId && l.partyAccountId===e.partyAccountId && l.currencyCode===e.currencyCode && l.source==='SYSTEM' && l.sourceDocumentType==='PURCHASE_RETURN' && l.sourceDocumentId===document.id && l.debitMinor===e.debit && l.creditMinor===e.credit && l.baseDebitMinor===e.baseDebit && l.baseCreditMinor===e.baseCredit && (()=>{const actual=journalPurchaseFx(l,j.baseCurrencyCode);return !!actual&&(e.fx?samePurchaseFx(actual,e.fx)&&(actual.reference===null||l.fxRateSource===PURCHASE_CARRY_SOURCE):actual.reference===null)})()})) return false
  if (j.postingHash!==returnCreditJournalHash(document,original,j)) return false
  const afterHash=creditHash({lineFingerprint:j.postingHash,status:'POSTED',version:1})
  const events=await tx.auditEvent.findMany({where:{...scope,resourceType:'JOURNAL_ENTRY',resourceId:j.id,actionCode:'PURCHASE_RETURN_CREDIT_POST',resourceVersionAfter:1,outcome:'SUCCESS',isFinancialEvent:true,actorUserId:j.postedById,afterStateHash:afterHash},select:{eventHash:true,chainKey:true,chainSequence:true,previousEventHash:true},take:2})
  const event=events[0]
  if(events.length!==1||!event||!event.chainKey||! /^[a-f0-9]{64}$/.test(event.eventHash)||event.chainSequence<1n)return false
  if(event.chainSequence===1n)return event.previousEventHash===null
  const prior=await tx.auditEvent.findFirst({where:{tenantId:scope.tenantId,chainKey:event.chainKey,chainSequence:event.chainSequence-1n},select:{eventHash:true}})
  return !!prior&&prior.eventHash===event.previousEventHash
}

export async function findReturnCreditJournals(tx:Prisma.TransactionClient,document:ReturnDocument):Promise<CreditJournal[]> {
  return tx.journalEntry.findMany({where:{tenantId:document.tenantId,legalEntityId:document.legalEntityId,OR:[{purchaseReturnId:document.id},{sourceType:'PURCHASE_RETURN',sourceDocumentId:document.id}]},include:{lines:{take:5}},take:2})
}


import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovement } from '../../../../generated/prisma/client'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { findVerifiedPurchaseInvoiceJournal } from '../purchasing/purchasing.invoices.integrity'

/** A posted physical return becomes a valued issue only with verified credit evidence. */
export async function readVerifiedPurchaseReturnValue(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor, movement: StockMovement, currency: string
): Promise<{ cost: bigint; recognizedAt: Date }> {
  if (movement.tenantId !== actor.tenantId || movement.movementType !== 'PURCHASE_RETURN_ISSUE' ||
    movement.sourceType !== 'PURCHASE_RETURN' || !movement.purchaseReturnId ||
    movement.sourceDocumentId !== movement.purchaseReturnId ||
    movement.sourceEventId !== movement.purchaseReturnId || movement.quantityDeltaScaled >= 0n) {
    throw new RpcFault('CONFLICT')
  }
  const scope = { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId }
  const document = await tx.purchaseReturn.findFirst({ where: { ...scope, id: movement.purchaseReturnId },
    include: { lines: { take: 101 } } })
  if (!document || !await verifyReturnCreditSource(tx, document)) throw new RpcFault('CONFLICT')
  const line = document.lines.find(row => row.lineKey === movement.sourceLineKey)
  if (!line || line.taxMinor < 0n || line.lineTotalMinor <= line.taxMinor ||
    line.warehouseId !== movement.warehouseId || line.productId !== movement.productId ||
    line.productVariantId !== movement.productVariantId || line.unitId !== movement.unitId ||
    line.returnedQuantityScaled !== -movement.quantityDeltaScaled || line.quantityScale !== movement.quantityScale ||
    document.originalPurchaseInvoiceId !== movement.purchaseInvoiceId) throw new RpcFault('CONFLICT')
  const invoice = await tx.purchaseInvoice.findFirst({ where: { ...scope, id: document.originalPurchaseInvoiceId },
    include: { lines: true } })
  if (!invoice) throw new RpcFault('CONFLICT')
  const original = await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice)
  const journals = await findReturnCreditJournals(tx, document)
  if (!original || journals.length !== 1 || !journals[0].postedAt ||
    !await verifyReturnCreditJournal(tx, document, original, journals[0]) ||
    journals[0].baseCurrencyCode !== currency) throw new RpcFault('CONFLICT')
  const payable=original.lines.find(l=>l.lineKey==='PAYABLE')
  const fx=payable?journalPurchaseFx(payable,currency):null
  if(!fx||payable?.currencyCode!==line.currencyCode)throw new RpcFault('CONFLICT')
  const stock=await readPostedPurchaseReturnStockEvidence(tx,document)
  if(!stock)throw new RpcFault('CONFLICT')
  // Legacy returns used the original invoice value. New returns carry the
  // independently audited, weighted-average issue cost and balanced variance journal.
  if(stock.totalCostMinor===null){
    const cost=purchaseLineBaseCost(document.lines,line.id,fx)
    const inventoryTotal=splitPurchaseBase(document.lines.reduce((acc,row)=>acc+row.lineTotalMinor-row.taxMinor,0n),0n,0n,fx).inventory
    const credit=journals[0].lines.find(row=>row.lineKey==='INVENTORY')
    if(!credit||credit.creditMinor!==inventoryTotal)throw new RpcFault('CONFLICT')
    return {cost,recognizedAt:journals[0].postedAt}
  }
  const cost=stock.perLineCost.get(line.lineKey)
  if(cost===undefined||movement.totalCostMinor!==cost||movement.costCurrencyCode!==currency||
    movement.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||stock.currencyCode!==currency)throw new RpcFault('CONFLICT')
  const credit=journals[0].lines.find(row=>row.lineKey==='INVENTORY')
  if(stock.totalCostMinor===0n?!!credit:!credit||credit.creditMinor!==stock.totalCostMinor)throw new RpcFault('CONFLICT')
  return {cost,recognizedAt:journals[0].postedAt}
}
