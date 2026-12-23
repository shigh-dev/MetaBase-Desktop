import {connectDatabase} from '../../database/client'
import {RpcFault,type RpcContext} from '../../platform/ipc/rpc-router'
import {authorizePartyOpening,requirePartyOpeningScope} from '../accounting/accounting.party-opening.setup'
import {verifyPartyOpening} from './parties.opening.integrity'
import {authorizePaperReturn,requirePaperReturnScope} from '../trade-returns/trade-returns.access'
import {verifyPaperReturn} from '../trade-returns/trade-returns.integrity'
import {verifyPaperCorrection} from '../trade-returns/trade-returns.correction.integrity'
import {authorizeSalesReturn} from '../sales-returns/sales-returns.access'
import {readVerifiedSalesReturnCredits} from '../sales-returns/sales-returns.posting'
import {authorizePurchaseReturnOperation,PURCHASE_RETURN_PERMISSIONS} from '../purchase-returns/purchase-returns.permission-definitions'
import {verifyReturnCreditSource,verifyReturnCreditJournal,findReturnCreditJournals} from '../purchase-returns/purchase-returns.credit.ledger'
import {findVerifiedPurchaseInvoiceJournal} from '../purchasing/purchasing.invoices.integrity'
import type {Tx} from '../payments/payments.party-settlements.integrity'
import {samePaymentsActor} from '../payments/payments.access'
import type {AuthorizedFeatureActor} from '../../platform/authorization/feature.authorization'
import type {EvidenceDocumentRef} from '../../../shared/contracts/party-evidence'
const fail=():never=>{throw new RpcFault('CONFLICT')}
export async function authorizeFinancialDocument(ctx:RpcContext,q:EvidenceDocumentRef,write=false){
 const a=await authorizePartyOpening(ctx,q,write)
 if(q.kind==='SALES_RETURN'){
  const b=await authorizeSalesReturn(ctx,q,write);if(!samePaymentsActor(a,b))throw new RpcFault('ACCESS_DENIED')
 }else if(q.kind==='PURCHASE_RETURN'){
  for(const perm of [PURCHASE_RETURN_PERMISSIONS.VIEW,PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,...(write?[PURCHASE_RETURN_PERMISSIONS.MANAGE]:[])]){
   const b=await authorizePurchaseReturnOperation(ctx,perm,q.legalEntityId,q.branchId);if(!samePaymentsActor(a,b))throw new RpcFault('ACCESS_DENIED')
  }
 }else if(q.kind==='PAPER_RETURN'||q.kind==='PAPER_CORRECTION'){
  // Paper document proof is accessible only to holders of both roles, including sensitive accounts.
  for(const d of ['SALES','PURCHASE'] as const){const b=await authorizePaperReturn(ctx,q,d,write);if(!samePaymentsActor(a,b))throw new RpcFault('ACCESS_DENIED')}
 }
 return a
}
export async function readFinancialDocument(tx:Tx,actor:AuthorizedFeatureActor,q:EvidenceDocumentRef){
 const scope=await requirePartyOpeningScope(tx,actor,q)
 if(q.kind==='PAPER_RETURN'||q.kind==='PAPER_CORRECTION')await requirePaperReturnScope(tx,actor,q,false)
 const base=(x:{party:string;code:string;date:Date;currency:string;minorUnits:number;amount:bigint;description:string;reference:string;journalId:string;proof:string;lines?:{name:string;quantity:string;amount:string}[];before?:bigint;after?:bigint;corrected?:boolean})=>x
 if(q.kind==='OPENING'){
  const o=await tx.partyOpening.findFirst({where:{...scope,id:q.documentId},include:{party:{select:{displayName:true}},reversedBy:{select:{id:true}}}})
  if(!o)return fail();await verifyPartyOpening(tx,o)
  return base({party:o.party.displayName,code:o.documentCode,date:o.postedAt,currency:o.currencyCode,minorUnits:o.currencyMinorUnits,amount:o.amountMinor,description:o.description,reference:o.paperReference+' · '+o.paperDate.toISOString().slice(0,10)+' · '+o.accountType,journalId:o.journalEntryId,proof:o.requestHash,corrected:!!o.reversedBy||!!o.reversesOpeningId})
 }
 if(q.kind==='PAPER_RETURN'||q.kind==='PAPER_CORRECTION'){
  const c=q.kind==='PAPER_CORRECTION'?await tx.legacyTradeReturnCorrection.findFirst({where:{id:q.documentId,original:{evidence:{opening:scope}}}}):null
  if(q.kind==='PAPER_CORRECTION'&&!c)return fail()
  const r=await tx.legacyTradeReturn.findFirst({where:{id:c?.returnId??q.documentId,evidence:{opening:scope}},include:{correction:true,evidence:{include:{opening:{include:{party:{select:{displayName:true}}}}}}}})
  if(!r)return fail();const e=r.evidence,o=e.opening
  const p=await verifyPaperReturn(tx,r,e,o);if(r.correction)await verifyPaperCorrection(tx,r.correction,r,e,o)
  const product=await tx.product.findFirst({where:{tenantId:scope.tenantId,id:e.productId},select:{name:true}})
  return base({party:o.party.displayName,code:c?.reference??r.reference,date:c?.postedAt??r.postedAt,currency:o.currencyCode,minorUnits:o.currencyMinorUnits,amount:r.amountMinor,description:c?.description??r.description,reference:e.reference+' · '+o.accountType,journalId:c?.journalId??p.j.id,proof:c?.postingHash??r.postingHash,before:c?.openingBeforeMinor??r.openingBeforeMinor,after:c?.openingAfterMinor??r.openingAfterMinor,corrected:!!c||!!r.correction,lines:[{name:product?.name??e.productId,quantity:(await import('../../../shared/contracts/printing/printing-document')).formatPrintScaled(r.quantityScaled.toString(),e.quantityScale),amount:r.amountMinor.toString()}]})
 }
 if(q.kind==='SALES_RETURN'){
  const r=await tx.salesReturn.findFirst({where:{...scope,id:q.documentId,status:'POSTED'},include:{lines:true}})
  if(!r||!r.postedAt||!r.customerPartyId)return fail()
  await readVerifiedSalesReturnCredits(tx,actor,{...q,invoiceId:r.originalSalesInvoiceId})
  const j=await tx.journalEntry.findFirst({where:{...scope,salesReturnId:r.id,status:'POSTED'},include:{lines:true}})
  const party=await tx.party.findFirst({where:{tenantId:scope.tenantId,id:r.customerPartyId},select:{displayName:true}})
  if(!j||!j.postingHash||!party)return fail()
  const amount=r.lines.reduce((n,l)=>n+l.lineTotalMinor,0n),currency=j.baseCurrencyCode,units=await tx.currency.findUnique({where:{code:currency},select:{minorUnits:true}})
  if(!units||amount<=0n)return fail()
  const fmt=(await import('../../../shared/contracts/printing/printing-document')).formatPrintScaled
  const invoice=await tx.salesInvoice.findFirst({where:{...scope,id:r.originalSalesInvoiceId},select:{invoiceCode:true}})
  if(!invoice)return fail()
  return base({party:party.displayName,code:r.returnCode,date:r.postedAt,currency,minorUnits:units.minorUnits,amount,description:r.reason??'',reference:invoice.invoiceCode,journalId:j.id,proof:j.postingHash,lines:r.lines.map(l=>({name:l.productNameSnapshot,quantity:fmt(l.returnedQuantityScaled.toString(),l.quantityScale),amount:l.lineTotalMinor.toString()}))})
 }
 const r=await tx.purchaseReturn.findFirst({where:{...scope,id:q.documentId,status:'POSTED'},include:{lines:true}})
 if(!r||!r.postedAt||!await verifyReturnCreditSource(tx,r))return fail()
 const invoice=await tx.purchaseInvoice.findFirst({where:{...scope,id:r.originalPurchaseInvoiceId},include:{lines:true}})
 if(!invoice)return fail()
 const j0=await findVerifiedPurchaseInvoiceJournal(tx,actor,invoice),js=await findReturnCreditJournals(tx,r)
 if(!j0||js.length!==1||!await verifyReturnCreditJournal(tx,r,j0,js[0])||!js[0].postingHash)return fail()
 const party=await tx.party.findFirst({where:{tenantId:scope.tenantId,id:r.supplierPartyId},select:{displayName:true}}),units=await tx.currency.findUnique({where:{code:js[0].baseCurrencyCode},select:{minorUnits:true}})
 if(!party||!units)return fail()
 const fmt=(await import('../../../shared/contracts/printing/printing-document')).formatPrintScaled
 return base({party:party.displayName,code:r.returnCode,date:r.postedAt,currency:js[0].baseCurrencyCode,minorUnits:units.minorUnits,amount:js[0].baseDebitMinor,description:r.description??r.reason??'',reference:invoice.invoiceCode,journalId:js[0].id,proof:js[0].postingHash!,lines:r.lines.map(l=>({name:l.productNameSnapshot,quantity:fmt(l.returnedQuantityScaled.toString(),l.quantityScale),amount:l.lineTotalMinor.toString()}))})
}
export async function loadFinancialDocument(ctx:RpcContext,q:EvidenceDocumentRef){
 const actor=await authorizeFinancialDocument(ctx,q),db=await connectDatabase()
 return db.$transaction(tx=>readFinancialDocument(tx,actor,q))
}
