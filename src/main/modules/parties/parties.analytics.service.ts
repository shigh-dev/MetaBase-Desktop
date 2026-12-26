import { connectDatabase } from '../../database/client'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { PartyAnalyticsRequest,PartyAnalyticsResult } from '../../../shared/contracts/party-analytics'
import { authorizePartyOpening, requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import { resolveDashboardReadAccess,requireUnchangedDashboardReadAccess } from '../dashboard/dashboard.service'
import { requireDashboardActiveBranch } from '../dashboard/dashboard.scope'
import { hasInvoiceAnalyticsAccess } from '../dashboard/dashboard-labor.service'
import { resolveDashboardPeriod, DashboardPeriodError } from '../dashboard/dashboard-period'
import { readInvoiceAnalytics,analyticsAmounts } from '../dashboard/dashboard-invoice-analytics.service'
import { addDashboardAmount } from '../dashboard/dashboard-commerce.service'
import { readPartyFinancialAccounts } from './parties.financial-account.service'

export async function readPartyAnalytics(context:RpcContext,query:PartyAnalyticsRequest):Promise<PartyAnalyticsResult>{
  const request={legalEntityId:query.legalEntityId,branchId:query.branchId,period:query.period}
  const actor=await authorizePartyOpening(context,request,false)
  const access=await resolveDashboardReadAccess(context,request)
  if(!hasInvoiceAnalyticsAccess(access)||access.actor.tenantId!==actor.tenantId||access.actor.userId!==actor.userId||
    access.actor.deviceId!==actor.deviceId||access.actor.membershipId!==actor.membershipId||access.actor.sessionId!==actor.sessionId)throw new RpcFault('ACCESS_DENIED')
  const db=await connectDatabase()
  const result=await db.$transaction(async tx=>{
    const scope=await requirePartyOpeningScope(tx,actor,request)
    const active=await requireDashboardActiveBranch(tx,access.actor,request)
    const [party,branch]=await Promise.all([tx.party.findFirst({where:{tenantId:actor.tenantId,id:query.partyId},select:{id:true}}),tx.branch.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,id:scope.branchId},select:{id:true,name:true}})])
    if(!party||!branch)throw new RpcFault('INVALID_REQUEST')
    const now=new Date()
    let period
    try{period=resolveDashboardPeriod(query.period,active.timeZone,now)}
    catch(e){if(e instanceof DashboardPeriodError)throw new RpcFault(e.reason==='INVALID_PERIOD'?'INVALID_PAYLOAD':'UNAVAILABLE');throw e}
    const analytics=await readInvoiceAnalytics(tx,{actor:access.actor,query,period,branches:[branch],partyId:party.id,laborOnly:false,now})
    const date={gte:new Date(period.fromInclusive),lt:new Date(Math.min(Date.parse(period.toExclusive),now.getTime()+1))}
    const [accounts,invalid]=await Promise.all([
      readPartyFinancialAccounts(tx,scope,[party.id]),
      tx.journalLine.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccount:{is:{partyId:party.id}},entry:{...scope,status:{in:['POSTED','REVERSED']}},OR:[{debitMinor:{lt:0n}},{creditMinor:{lt:0n}},{debitMinor:{gt:0n},creditMinor:{gt:0n}},{entry:{postingHash:null}}]},select:{id:true}})
    ])
    if(invalid)throw new RpcFault('CONFLICT')
    const receivables=new Map<string,bigint>(),payables=new Map<string,bigint>()
    for(const account of accounts.get(party.id)??[]){
      const normal=BigInt(account.balanceMinor)*(account.accountType==='RECEIVABLE'?1n:-1n)
      if(normal>0n)addDashboardAmount(receivables,account.currencyCode,normal)
      if(normal<0n)addDashboardAmount(payables,account.currencyCode,-normal)
    }
    async function ledger(source:'PAYMENT'|'SALES_RETURN'|'PURCHASE_RETURN',accountType:'RECEIVABLE'|'PAYABLE'){
      const rows=await tx.journalLine.groupBy({by:['currencyCode'],where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccount:{is:{partyId:party!.id,accountType}},entry:{...scope,status:{in:['POSTED','REVERSED']},sourceType:source,accountingDate:date}},_sum:{debitMinor:true,creditMinor:true}})
      return analyticsAmounts(tx,new Map(rows.map(r=>[r.currencyCode,((r._sum.creditMinor??0n)-(r._sum.debitMinor??0n))*(accountType==='RECEIVABLE'?1n:-1n)])))
    }
    const [received,paid,salesReturns,purchaseReturns,receivableAmounts,payableAmounts]=await Promise.all([
      ledger('PAYMENT','RECEIVABLE'),ledger('PAYMENT','PAYABLE'),ledger('SALES_RETURN','RECEIVABLE'),ledger('PURCHASE_RETURN','PAYABLE'),analyticsAmounts(tx,receivables),analyticsAmounts(tx,payables)
    ])
    return {...analytics,partyId:party.id,received,paid,salesReturns,purchaseReturns,receivables:receivableAmounts,payables:payableAmounts}
  },{timeout:45000})
  await requireUnchangedDashboardReadAccess(context,request,access)
  const current=await authorizePartyOpening(context,request,false)
  if(current.tenantId!==actor.tenantId||current.userId!==actor.userId||current.deviceId!==actor.deviceId||current.membershipId!==actor.membershipId||current.sessionId!==actor.sessionId)throw new RpcFault('ACCESS_DENIED')
  return result
}
