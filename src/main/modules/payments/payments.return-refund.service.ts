import type {AuthorizedFeatureActor} from '../../platform/authorization/feature.authorization'
import type {PartyAccount} from '../../../../generated/prisma/client'
import {loadInvoice as saleInvoice} from '../sales/sales.settlement.service'
import {loadInvoice as purchaseInvoice} from '../purchasing/purchasing.settlement.service'
import {readVerifiedSalesReturnCredits} from '../sales-returns/sales-returns.posting'
import {fail,type Tx,type Scope} from './payments.party-settlements.integrity'
import type {AllocationTarget} from './payments.party-allocation.service'
import {returnRefundRemaining} from '../../../shared/contracts/payments/party-settlements'
export async function readReturnRefundTarget(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope,account:PartyAccount,invoiceId:string):Promise<AllocationTarget>{
 const q={legalEntityId:scope.legalEntityId,branchId:scope.branchId,invoiceId}
 const state=account.accountType==='RECEIVABLE'?await saleInvoice(tx,actor,q,readVerifiedSalesReturnCredits):await purchaseInvoice(tx,actor,q)
 if(state.account.id!==account.id||state.currencyCode!==account.currencyCode)return fail()
 const outstanding=returnRefundRemaining(state.total,state.paid,state.credited,state.refunded)
 const total=returnRefundRemaining(state.total,state.paid,state.credited,0n)
 const date=state.invoice.invoiceDate,code=state.invoice.invoiceCode
 const allocationCount=await tx.payment.count({where:{...scope,sourceDocumentType:'PARTY_SETTLEMENT_V1',sourceDocumentId:invoiceId,status:'POSTED'}})
 const baseOutstanding='bookOutstanding' in state && outstanding>0n ? -state.bookOutstanding:outstanding
 const baseTotal='baseRefunded' in state ? baseOutstanding+state.baseRefunded:total
 if(baseOutstanding<0n||baseTotal<0n||outstanding===0n&&baseOutstanding!==0n||outstanding>0n&&baseOutstanding<=0n)return fail()
 return {view:{id:invoiceId,kind:'RETURN',code,date:date.toISOString(),description:null,amountMinor:state.total.toString(),outstandingMinor:outstanding.toString(),verified:true},total,baseTotal,outstanding,baseOutstanding,date,allocationCount}
}
