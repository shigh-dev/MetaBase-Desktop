// src/main/modules/payments/payments.customer-debts.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { movementKind,settlementPurposeFromNotes,settlementInvoiceFromNotes } from '../../../shared/contracts/payments/payment-display'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSensitivePayment, authorizePayment, PAYMENTS_PERMISSIONS, requirePaymentsActiveDevice, authorizePaymentMethodManage } from './payments.access'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorize, requireScope, configuration, writeReceipt } from '../sales/sales.settlement.service'
import { prepareSalesReceiptSetup } from '../sales/sales.settlement.setup'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { readAccountLedger } from './payments.customer-account-ledger.service'
import { readDashboardCashLedger } from '../dashboard/dashboard-finance.service'
import type { DebtScope, DebtList, DebtPost, DebtReceipt, DebtCash } from '../../../shared/contracts/payments/customer-debts'
import type { PaymentBranchScope } from '../../../shared/contracts/payments/payment-common'
const fail=():never=>{throw new RpcFault('CONFLICT')}
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000} as const
export const customerDebtsService={
  async list(ctx:RpcContext,q:PaymentBranchScope):Promise<DebtList>{
    const a=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId),db=await connectDatabase()
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,a,q.legalEntityId,q.branchId)
      const ids=await tx.journalLine.groupBy({by:['partyAccountId'],where:{tenantId:a.tenantId,legalEntityId:q.legalEntityId,partyAccountId:{not:null},partyAccount:{is:{accountType:'RECEIVABLE'}},entry:{branchId:q.branchId,status:'POSTED'}}})
      const accounts:DebtList["accounts"]=[],totals=new Map<string,{currencyCode:string;minorUnits:number;amountMinor:string}>()
      for(const id of ids){if(!id.partyAccountId)continue;const x=(await readAccountLedger(tx,a,{...q,accountId:id.partyAccountId})).view
        if(BigInt(x.balanceMinor)>0n){accounts.push(x);const prev=totals.get(x.currencyCode);totals.set(x.currencyCode,{currencyCode:x.currencyCode,minorUnits:x.minorUnits,amountMinor:(BigInt(prev?.amountMinor??'0')+BigInt(x.balanceMinor)).toString()})}
      }

      return {accounts,totals:[...totals.values()]}
    },options)
  },
  async detail(ctx:RpcContext,q:DebtScope){
    const a=await authorizeSensitivePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,q.legalEntityId,q.branchId),db=await connectDatabase()
    return db.$transaction(async tx=>{await requirePaymentsActiveDevice(tx,a,q.legalEntityId,q.branchId);return (await readAccountLedger(tx,a,q)).view},options)
  },
  async post(ctx:RpcContext,q:DebtPost):Promise<DebtReceipt>{
    const actor=await authorize(ctx,q),db=await connectDatabase()
    return db.$transaction(async tx=>{
      const ledger=await readAccountLedger(tx,actor,q)
      await requirePaymentsActiveDevice(tx,actor,q.legalEntityId,q.branchId)
      const payments=[...ledger.rows,...ledger.states.flatMap(s=>s.payments)]
      const replayIds=new Set(payments.filter(p=>p.idempotencyKey===q.idempotencyKey).map(p=>p.id))
      const replay=ledger.view.receipts.find(r=>replayIds.has(r.id))
      if(replay){
        const original=payments.find(p=>p.id===replay.id)
        if(!original||original.createdById!==actor.userId||original.originDeviceId!==actor.deviceId||replay.amountMinor!==q.amountMinor||replay.beforeMinor!==q.expectedBalanceMinor||replay.invoiceId!==(q.invoiceId??null)||replay.description!==(q.description??null))return fail()
        return replay
      }
      const amount=BigInt(q.amountMinor)
      if(ledger.balance.toString()!==q.expectedBalanceMinor||amount>ledger.balance||amount<=0n||(!q.invoiceId&&amount>ledger.legacyBalance))return fail()
      const state=q.invoiceId?ledger.states.find(s=>s.invoice.id===q.invoiceId):ledger.states.find(s=>s.outstanding>0n)
      if(!state||state.outstanding<=0n||(q.invoiceId&&amount>state.outstanding))return fail()
      const ref={legalEntityId:q.legalEntityId,branchId:q.branchId,invoiceId:state.invoice.id}
      await requireScope(tx,actor,ref)
      const now=new Date()
      let conf=await configuration(tx,state,now)
      if(conf.blocker==='RULES_NOT_READY'){
        const authorities=await Promise.all([authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,q.legalEntityId),authorizePaymentMethodManage(ctx)])
        if(authorities.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.deviceId!==actor.deviceId||a.membershipId!==actor.membershipId||a.sessionId!==actor.sessionId))throw new RpcFault('ACCESS_DENIED')
        const plan=await prepareSalesReceiptSetup(tx,actor,ref,now,readVerifiedSalesReturnCredits)
        if(plan.status!=='PREVIEW'||!plan.fingerprint)return fail()
        await prepareSalesReceiptSetup(tx,actor,{...ref,fingerprint:plan.fingerprint,confirmed:true},now,readVerifiedSalesReturnCredits)
        conf=await configuration(tx,state,now)
      }
      if(conf.blocker!==null)return fail()
      if(q.invoiceId&&((!state.invoice.allowPartialPayment||!state.account.allowPartialSettlement||!conf.method.allowPartialPayment||state.payments.length>=199)&&amount!==state.outstanding||state.payments.length>=200))return fail()
      if(!q.invoiceId&&(!state.account.allowPartialSettlement||!conf.method.allowPartialPayment)&&amount!==ledger.legacyBalance)return fail()
      const store=await tx.legalEntity.findFirst({where:{tenantId:actor.tenantId,id:q.legalEntityId},select:{name:true}})
      const user=await tx.user.findUnique({where:{id:actor.userId},select:{username:true}})
      const snapshot=JSON.stringify({format:'customer-account-receipt-v1',before:ledger.balance.toString(),after:(ledger.balance-amount).toString(),storeName:store?.name??'',receiver:user?.username??actor.userId,phone:ledger.view.phone??''})
      const payment=await writeReceipt(tx,actor,state,conf,{...ref,version:state.invoice.version,currencyCode:state.currencyCode,amountMinor:q.amountMinor,expectedOutstandingMinor:state.outstanding.toString(),configurationFingerprint:conf.fingerprint,idempotencyKey:q.idempotencyKey,confirmed:true},amount,now,!q.invoiceId,q.description,snapshot)
      const saved=(await readAccountLedger(tx,actor,q)).view
      if(saved.balanceMinor!==(ledger.balance-amount).toString())return fail()
      const receipt=saved.receipts.find(r=>r.id===payment.id)
      if(!receipt)return fail()
      return receipt
    },options)
  },
  async cash(ctx:RpcContext,q:PaymentBranchScope):Promise<DebtCash>{
    const actor=await authorizePayment(ctx,PAYMENTS_PERMISSIONS.CASH_VIEW,q.legalEntityId,q.branchId),db=await connectDatabase()
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,actor,q.legalEntityId,q.branchId)
      const scope={...q,tenantId:actor.tenantId},balance=await readDashboardCashLedger(tx,scope,new Date())
      if(balance.status!=='READY')return {balance,movements:[],more:false}
      const lines=await tx.journalLine.findMany({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,ledgerAccount:{is:{isCashAccount:true}},entry:{...scope,status:'POSTED'}},select:{id:true,currencyCode:true,debitMinor:true,creditMinor:true,sourceDocumentType:true,entry:{select:{entryCode:true,accountingDate:true,sourceType:true,sourceDocumentNumber:true,documentNumber:true,reversesJournalEntryId:true,salesInvoice:{select:{invoiceCode:true}},purchaseInvoice:{select:{invoiceCode:true}},salesReturn:{select:{originalInvoice:{select:{invoiceCode:true}}}},purchaseReturn:{select:{originalInvoice:{select:{invoiceCode:true}}}},payment:{select:{sourceDocumentType:true,reversesPaymentId:true,internalNotes:true,allocations:{where:{status:'POSTED',targetType:{in:['SALES_INVOICE','PURCHASE_INVOICE']}},select:{targetDocumentNumberSnapshot:true},take:2}}}}}},orderBy:[{entry:{accountingDate:'desc'}},{id:'desc'}],take:501})
      return {balance,more:lines.length>500,movements:lines.slice(0,500).map(l=>({id:l.id,code:l.entry.entryCode,date:l.entry.accountingDate.toISOString(),source:l.entry.sourceType,movementKind:movementKind(l.entry.sourceType,l.sourceDocumentType,!!l.entry.reversesJournalEntryId||!!l.entry.payment?.reversesPaymentId,l.entry.payment?.sourceDocumentType==='PARTY_SETTLEMENT_V1'?settlementPurposeFromNotes(l.entry.payment.internalNotes):null),invoiceCode:l.entry.salesInvoice?.invoiceCode??l.entry.purchaseInvoice?.invoiceCode??l.entry.salesReturn?.originalInvoice.invoiceCode??l.entry.purchaseReturn?.originalInvoice.invoiceCode??(l.entry.payment?.allocations.length===1?l.entry.payment.allocations[0].targetDocumentNumberSnapshot:null)??(l.entry.payment?.sourceDocumentType==='PARTY_SETTLEMENT_V1'?settlementInvoiceFromNotes(l.entry.payment.internalNotes):null)??(['SALES_INVOICE','PURCHASE_INVOICE'].includes(l.entry.sourceType)?l.entry.sourceDocumentNumber??l.entry.documentNumber:null),currencyCode:l.currencyCode,minorUnits:balance.value.find(x=>x.currencyCode===l.currencyCode)?.minorUnits??0,inMinor:l.debitMinor.toString(),outMinor:l.creditMinor.toString()}))}
    },options)
  }
}
