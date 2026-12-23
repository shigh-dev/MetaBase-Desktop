import type { Prisma,PartyAccount,LedgerAccount,PaymentMethod } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { paymentWorkflowDigest,appendPaymentWorkflowAudit } from './payments.workflow.audit'
import { PARTY_SETTLEMENT_SOURCE,settlementDirection,type PartySettlementOperation,type PartySettlementTargetKind } from '../../../shared/contracts/payments/party-settlements'
import { isPaymentSignedMinor,isPaymentMinor,isPaymentId } from '../../../shared/contracts/payments/payment-common'
import { readPartyFinancialAccounts } from '../parties/parties.financial-account.service'
export type Tx=Prisma.TransactionClient
export type Scope={tenantId:string;legalEntityId:string;branchId:string}
export const MAX=9223372036854775807n
export const fail=():never=>{throw new RpcFault('CONFLICT')}
export const partyProofInclude={allocations:{take:2},journalEntries:{take:2,include:{lines:{take:4}}}} as const
export type PartyPaymentProof=Prisma.PaymentGetPayload<{include:typeof partyProofInclude}>
export interface SettlementSnapshot {
 format:'party-settlement-v1';requestHash:string;accountType:'RECEIVABLE'|'PAYABLE';purpose:PartySettlementOperation|'REVERSAL';targetKind:Exclude<PartySettlementTargetKind,'INVOICE'>|null;targetId:string|null;targetCode:string|null;before:string;after:string;partyBaseMinor:string;cashBaseMinor:string;minorUnits:number;baseCurrencyCode:string;storeName:string;operator:string;reference:string;rateId:string|null
}
export function settlementSnapshot(p:{internalNotes:string|null}):SettlementSnapshot{
 let v:any
 try{v=JSON.parse(p.internalNotes??'')}catch{return fail()}
 if(!v||v.format!=='party-settlement-v1'||typeof v.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(v.requestHash)||!['RECEIVABLE','PAYABLE'].includes(v.accountType)||!['SETTLE','LOAN','ADVANCE','REFUND','REVERSAL'].includes(v.purpose)||
    !(v.targetKind===null||v.targetKind==='OPENING'||v.targetKind==='CREDIT'||v.targetKind==='RETURN')||
    (v.targetKind===null?v.targetId!==null:!isPaymentId(v.targetId))||
    (v.targetKind===null?v.targetCode!==null:typeof v.targetCode!=='string')||!isPaymentSignedMinor(v.before)||!isPaymentSignedMinor(v.after)||!isPaymentMinor(v.partyBaseMinor)||!isPaymentMinor(v.cashBaseMinor)||!Number.isInteger(v.minorUnits)||v.minorUnits<0||v.minorUnits>6||typeof v.baseCurrencyCode!=='string'||typeof v.storeName!=='string'||typeof v.operator!=='string'||typeof v.reference!=='string'||!(v.rateId===null||typeof v.rateId==='string'))return fail()
 return v as SettlementSnapshot
}
export function partyPaymentHash(p:PartyPaymentProof):string{
 const j=p.journalEntries[0]
 if(!j)return fail()
 return paymentWorkflowDigest([PARTY_SETTLEMENT_SOURCE,p.id,p.tenantId,p.legalEntityId,p.branchId,p.partyId,p.partyAccountId,p.paymentMethodId,p.paymentCode,p.documentNumber,p.currencyCode,p.direction,p.amountMinor.toString(),p.allocatedAmountMinor.toString(),p.unallocatedAmountMinor.toString(),p.isAdvancePayment,p.referenceNumber,p.description,p.internalNotes,p.partyCodeSnapshot,p.partyNameSnapshot,p.sourceDocumentId,p.reversesPaymentId,p.idempotencyKey,p.postedAt?.toISOString()??null,p.postedById,p.originDeviceId,p.approvalReference,j.id,j.entryCode,j.accountingPeriodId,j.baseCurrencyCode,j.baseDebitMinor.toString(),j.baseCreditMinor.toString(),j.postedAt?.toISOString()??null,j.postedById,
  p.allocations.map(a=>[a.id,a.paymentId,a.partyAccountId,a.kind,a.targetType,a.partyOpeningId,a.partyPaymentId,a.amountMinor.toString(),a.targetTotalMinorSnapshot?.toString()??null,a.targetOutstandingBeforeMinor?.toString()??null,a.targetOutstandingAfterMinor?.toString()??null,a.targetDocumentNumberSnapshot,a.postedAt?.toISOString()??null]),
  [...j.lines].sort((a,b)=>a.lineNumber-b.lineNumber).map(l=>[l.id,l.lineNumber,l.lineKey,l.ledgerAccountId,l.partyAccountId,l.currencyCode,l.debitMinor.toString(),l.creditMinor.toString(),l.baseDebitMinor.toString(),l.baseCreditMinor.toString(),l.fxRateNumerator?.toString()??null,l.fxRateDenominator?.toString()??null,l.fxRateSource,l.fxRateReference,l.accountCodeSnapshot,l.accountTypeSnapshot,l.normalBalanceSnapshot])])
}
export async function verifyPartySettlement(tx:Tx,p:PartyPaymentProof,account?:Pick<PartyAccount,'id'|'partyId'|'accountType'|'currencyCode'|'ledgerAccountId'>):Promise<SettlementSnapshot>{
 const s=settlementSnapshot(p),j=p.journalEntries[0],a=p.allocations[0],party=j?.lines.find(l=>l.lineKey==='PARTY'),cash=j?.lines.find(l=>l.lineKey==='CASH'),fx=j?.lines.find(l=>l.lineKey==='FX')
 const reverse=s.purpose==='REVERSAL',allocated=s.targetKind!==null&&s.targetKind!=='RETURN'
 if(!reverse&&((s.purpose==='REFUND')!==(s.targetKind==='RETURN'))||s.purpose==='REFUND'&&(BigInt(s.before)>=0n||BigInt(s.after)>0n))return fail()
 if(p.source!=='SYSTEM'||p.sourceDocumentType!==PARTY_SETTLEMENT_SOURCE||p.sourceDocumentId!==(s.targetId??p.partyAccountId)||p.status!=='POSTED'||p.version!==1||!p.partyId||!p.partyAccountId||!p.postedAt||!p.postedById||p.approvedById!==p.postedById||!p.approvedAt||p.settlementStatus!=='NOT_REQUIRED'||p.requiresClearance||p.bankAccountId||p.posSessionId||p.posTerminalId||p.feeAmountMinor!==0n||p.amountMinor<=0n||p.amountMinor>MAX||p.reversedAt||p.voidedAt||Boolean(p.reversesPaymentId)!==reverse||p.allocatedAmountMinor!==(allocated?p.amountMinor:0n)||p.unallocatedAmountMinor!==(allocated?0n:p.amountMinor)||p.allocations.length!==(allocated?1:0)||p.referenceNumber!==s.reference||p.isAdvancePayment!==(s.purpose==='ADVANCE')||p.approvalReference!==`PARTY_SETTLEMENT:${s.requestHash}`||
  (!reverse&&((s.purpose==='SETTLE')!==allocated||p.direction!==settlementDirection(s.accountType,s.purpose as PartySettlementOperation)))||
  BigInt(s.after)-BigInt(s.before)!==(p.direction===settlementDirection(s.accountType,'SETTLE')?-p.amountMinor:p.amountMinor)||
  (account&&(account.id!==p.partyAccountId||account.partyId!==p.partyId||account.accountType!==s.accountType||account.currencyCode!==p.currencyCode||account.ledgerAccountId!==party?.ledgerAccountId))||
  p.journalEntries.length!==1||!j||j.status!=='POSTED'||j.sourceType!=='PAYMENT'||j.paymentId!==p.id||j.sourceDocumentId!==p.id||j.tenantId!==p.tenantId||j.legalEntityId!==p.legalEntityId||j.branchId!==p.branchId||j.postedById!==p.postedById||j.postedAt?.getTime()!==p.postedAt.getTime()||j.baseCurrencyCode!==s.baseCurrencyCode||j.approvalReference!==p.approvalReference||j.postingHash!==partyPaymentHash(p)||j.calculationHash!==s.requestHash||j.lineCount!==j.lines.length||j.postedLineCount!==j.lines.length||j.lines.length!==(fx?3:2)||!party||!cash||party.partyAccountId!==p.partyAccountId||cash.partyAccountId!==null||party.ledgerAccountId===cash.ledgerAccountId)return fail()
 if(allocated&&(!a||a.tenantId!==p.tenantId||a.legalEntityId!==p.legalEntityId||a.branchId!==p.branchId||a.paymentId!==p.id||a.partyAccountId!==p.partyAccountId||a.currencyCode!==p.currencyCode||a.status!=='POSTED'||a.kind!==(reverse?'REVERSE':'APPLY')||a.amountMinor!==p.amountMinor||a.targetType!==(s.targetKind==='OPENING'?'PARTY_OPENING':'PARTY_PAYMENT')||(s.targetKind==='OPENING'?a.partyOpeningId!==s.targetId||a.partyPaymentId!==null:a.partyPaymentId!==s.targetId||a.partyOpeningId!==null)||a.targetOutstandingBeforeMinor===null||a.targetOutstandingAfterMinor===null||a.targetTotalMinorSnapshot===null||a.targetOutstandingBeforeMinor<0n||a.targetOutstandingAfterMinor<0n||a.targetOutstandingBeforeMinor>a.targetTotalMinorSnapshot||a.targetOutstandingAfterMinor>a.targetTotalMinorSnapshot||a.targetOutstandingBeforeMinor-a.targetOutstandingAfterMinor!==(reverse?-p.amountMinor:p.amountMinor)||!a.postedAt||a.postedById!==p.postedById||a.targetDocumentNumberSnapshot!==s.targetCode))return fail()
 const receipt=p.direction==='RECEIPT',partyBase=BigInt(s.partyBaseMinor),cashBase=BigInt(s.cashBaseMinor)
 if(party.currencyCode!==p.currencyCode||cash.currencyCode!==p.currencyCode||party.debitMinor!==(receipt?0n:p.amountMinor)||party.creditMinor!==(receipt?p.amountMinor:0n)||cash.debitMinor!==(receipt?p.amountMinor:0n)||cash.creditMinor!==(receipt?0n:p.amountMinor)||party.baseDebitMinor!==(receipt?0n:partyBase)||party.baseCreditMinor!==(receipt?partyBase:0n)||cash.baseDebitMinor!==(receipt?cashBase:0n)||cash.baseCreditMinor!==(receipt?0n:cashBase))return fail()
 let debit=0n,credit=0n
 for(const l of j.lines){
  if(l.tenantId!==p.tenantId||l.legalEntityId!==p.legalEntityId||l.journalEntryId!==j.id||l.sourceDocumentId!==p.id||l.sourceDocumentType!=='PAYMENT'||l.debitMinor<0n||l.creditMinor<0n||l.baseDebitMinor<0n||l.baseCreditMinor<0n||(l.debitMinor===0n)===(l.creditMinor===0n)||(l.baseDebitMinor===0n)===(l.baseCreditMinor===0n))return fail()
  if(l.currencyCode===s.baseCurrencyCode){if(l.fxRateNumerator!==null||l.fxRateDenominator!==null||l.debitMinor!==l.baseDebitMinor||l.creditMinor!==l.baseCreditMinor)return fail()}
  else{const n=l.fxRateNumerator,d=l.fxRateDenominator;if(l.fxRateSource!=='PARTY_SETTLEMENT_CARRY_V1'||!n||!d||n<=0n||d<=0n||(l.debitMinor*n+d/2n)/d!==l.baseDebitMinor||(l.creditMinor*n+d/2n)/d!==l.baseCreditMinor)return fail()}
  debit+=l.baseDebitMinor;credit+=l.baseCreditMinor
 }
 if(debit!==credit||debit<=0n||debit>MAX||debit!==j.baseDebitMinor||credit!==j.baseCreditMinor||Boolean(fx)!==(partyBase!==cashBase)||fx&&(fx.partyAccountId!==null||fx.currencyCode!==s.baseCurrencyCode||fx.ledgerAccountId===party.ledgerAccountId||fx.ledgerAccountId===cash.ledgerAccountId||!['OTHER_INCOME','OTHER_EXPENSE'].includes(fx.accountTypeSnapshot??'')))return fail()
 const expected=[{resourceType:'PAYMENT',resourceId:p.id,actionCode:'PARTY_SETTLEMENT_POST'},{resourceType:'JOURNAL_ENTRY',resourceId:j.id,actionCode:'PARTY_SETTLEMENT_JOURNAL'},...(a?[{resourceType:'PAYMENT_ALLOCATION',resourceId:a.id,actionCode:'PARTY_SETTLEMENT_ALLOCATE'}]:[])]
 const events=await tx.auditEvent.findMany({where:{tenantId:p.tenantId,legalEntityId:p.legalEntityId,branchId:p.branchId,actorUserId:p.postedById,originDeviceId:p.originDeviceId,resourceVersionAfter:1,outcome:'SUCCESS',isFinancialEvent:true,OR:expected},select:{resourceType:true,resourceId:true,actionCode:true,afterStateHash:true,afterSnapshot:true,eventHash:true},take:expected.length+1})
 const state={version:1,status:'POSTED',postingFingerprint:j.postingHash}
 if(events.length!==expected.length||expected.some(e=>!events.some(x=>x.resourceType===e.resourceType&&x.resourceId===e.resourceId&&x.actionCode===e.actionCode&&x.eventHash&&x.afterStateHash===paymentWorkflowDigest(state)&&paymentWorkflowDigest(x.afterSnapshot)===x.afterStateHash)))return fail()
 return s
}
export async function readSettlementAccount(tx:Tx,scope:Scope,id:string){
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const account=await tx.partyAccount.findFirst({where:{...entity,id},include:{party:{select:{id:true,code:true,displayName:true,status:true,archivedAt:true,mergedIntoPartyId:true}},currency:{select:{minorUnits:true,status:true}}}})
 if(!account)throw new RpcFault('INVALID_REQUEST')
 const summary=(await readPartyFinancialAccounts(tx,scope,[account.partyId])).get(account.partyId)?.find(a=>a.id===account.id)
 if(!summary||account.openingBalanceMinor!==0n)return fail()
 const view={id:account.id,partyId:account.partyId,partyName:account.party.displayName,partyCode:account.party.code,accountCode:account.accountCode,accountType:account.accountType,currencyCode:account.currencyCode,minorUnits:account.currency.minorUnits,balanceMinor:summary.balanceMinor,openingMinor:summary.openingMinor,status:account.status}
 return {account,view}
}
export function requireSettlementAccount(account:Awaited<ReturnType<typeof readSettlementAccount>>['account']){
 if(account.status!=='ACTIVE'||account.archivedAt||account.closedAt||account.suspendedAt||account.holdReasonCode||account.requireCreditApproval||account.version>=2147483647||account.party.status!=='ACTIVE'||account.party.archivedAt||account.party.mergedIntoPartyId||account.currency.status!=='ACTIVE'||account.currency.minorUnits<0||account.currency.minorUnits>6)return fail()
}
export function validCash(a:LedgerAccount,currency:string,base:string):boolean{
 return a.status==='ACTIVE'&&!a.archivedAt&&a.type==='ASSET'&&a.normalBalance==='DEBIT'&&a.isCashAccount&&!a.isBankAccount&&!a.isTaxAccount&&!a.requiresPartyAccount&&!a.requiresBankReconciliation&&a.isPostable&&a.allowAutomaticPosting&&a.version<2147483647&&(a.currencyPolicy==='SPECIFIC_CURRENCY'?a.currencyCode===currency:a.currencyPolicy==='MULTI_CURRENCY'||currency===base&&a.currencyPolicy==='BASE_ONLY')
}
export const validCashMethod=(m:PaymentMethod,direction:'RECEIPT'|'DISBURSEMENT')=>m.status==='ACTIVE'&&!m.archivedAt&&m.type==='CASH'&&m.isCashEquivalent&&!m.isElectronic&&!m.requiresReferenceNumber&&!m.requiresBankAccount&&!m.requiresCashDrawer&&!m.requiresPosSession&&!m.requiresApproval&&!m.requiresClearance&&!m.requiresExternalConfirmation&&!m.allowOfflineCapture&&!m.integrationKey&&!m.providerCode&&(direction==='RECEIPT'?m.allowReceipts:m.allowDisbursements)
export async function readCashPosition(tx:Tx,scope:Scope,ledger:LedgerAccount,currency:string,base:string,now:Date){
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId},where={...entity,ledgerAccountId:ledger.id,...(ledger.currencyPolicy==='MULTI_CURRENCY'?{currencyCode:currency}:{}),entry:{...scope,status:'POSTED' as const}}
 if(!validCash(ledger,currency,base)||await tx.journalLine.findFirst({where:{...entity,ledgerAccountId:ledger.id,entry:{...entity,branchId:null,status:{in:['POSTED','REVERSED']}}},select:{id:true}})||await tx.journalLine.findFirst({where:{...entity,ledgerAccountId:ledger.id,entry:{...scope,status:'REVERSED'}},select:{id:true}})||await tx.journalLine.findFirst({where:{...where,OR:[{currencyCode:{not:currency}},{entry:{baseCurrencyCode:{not:base}}},{entry:{postingHash:null}},{entry:{postedAt:null}},{entry:{postedById:null}},{entry:{accountingDate:{gt:now}}},{debitMinor:{lt:0n}},{creditMinor:{lt:0n}},{baseDebitMinor:{lt:0n}},{baseCreditMinor:{lt:0n}},{debitMinor:{gt:0n},creditMinor:{gt:0n}}]},select:{id:true}}))return fail()
 const totals=await tx.journalLine.aggregate({where,_sum:{debitMinor:true,creditMinor:true,baseDebitMinor:true,baseCreditMinor:true}})
 const native=(totals._sum.debitMinor??0n)-(totals._sum.creditMinor??0n),book=(totals._sum.baseDebitMinor??0n)-(totals._sum.baseCreditMinor??0n)
 if(native<0n||book<0n||(native===0n)!==(book===0n)||native>MAX||book>MAX||(currency===base&&native!==book))return fail()
 return {native,book}
}
export async function settlementAudit(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,p:PartyPaymentProof,proof:string){
 for(const e of [{resourceType:'PAYMENT' as const,resourceId:p.id,actionCode:'PARTY_SETTLEMENT_POST' as const},{resourceType:'JOURNAL_ENTRY' as const,resourceId:p.journalEntries[0].id,actionCode:'PARTY_SETTLEMENT_JOURNAL' as const},...(p.allocations[0]?[{resourceType:'PAYMENT_ALLOCATION' as const,resourceId:p.allocations[0].id,actionCode:'PARTY_SETTLEMENT_ALLOCATE' as const}]:[])]){
  await appendPaymentWorkflowAudit(tx,actor,{...scope,...e,beforeVersion:null,afterVersion:1,beforeStatus:null,afterStatus:'POSTED',fields:['status','amountMinor'],postingFingerprint:proof})
 }
}
