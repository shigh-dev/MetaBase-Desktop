import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { InvoiceAnalyticsQuery, InvoiceAnalyticsResult } from '../../../shared/contracts/invoice-analytics'
import { DASHBOARD_PERMISSIONS } from './dashboard.permissions'
import { authorizeDashboardBranch,requireDashboardActiveBranch,requireDashboardCurrentSession } from './dashboard.scope'
import { resolveDashboardReadAccess,requireUnchangedDashboardReadAccess } from './dashboard.service'
import { resolveDashboardPeriod,DashboardPeriodError } from './dashboard-period'
import { readInvoiceAnalytics } from './dashboard-invoice-analytics.service'

function same(a:AuthorizedFeatureActor,b:AuthorizedFeatureActor):boolean{
  return a.tenantId===b.tenantId&&a.userId===b.userId&&a.sessionId===b.sessionId&&a.membershipId===b.membershipId&&a.deviceId===b.deviceId
}
export function hasInvoiceAnalyticsAccess(a:Awaited<ReturnType<typeof resolveDashboardReadAccess>>):boolean{
  return a.sales&&a.salesReturns&&a.purchases&&a.finance&&a.receipts&&a.disbursements
}
export async function readDashboardLabor(context:RpcContext,query:InvoiceAnalyticsQuery):Promise<InvoiceAnalyticsResult>{
  const anchor={legalEntityId:query.legalEntityId,branchId:query.branchId,period:query.period}
  const actor=await authorizeDashboardBranch(context,anchor)
  const grant=()=>authorizeFeatureOperation(context,DASHBOARD_PERMISSIONS.BRANCH_ANALYTICS_VIEW,{scope:'LEGAL_ENTITY',legalEntityId:query.legalEntityId})
  if(!same(actor,await grant()))throw new RpcFault('ACCESS_DENIED')
  const db=await connectDatabase()
  const where={tenantId:actor.tenantId,legalEntityId:query.legalEntityId,status:'ACTIVE' as const,archivedAt:null}
  const initial=await db.$transaction(async tx=>({anchor:await requireDashboardActiveBranch(tx,actor,anchor),branches:await tx.branch.findMany({where,select:{id:true,name:true},orderBy:{id:'asc'},take:21})}))
  if(initial.branches.length>20)throw new RpcFault('UNAVAILABLE')
  const allowed:typeof initial.branches=[]
  const grants:{request:typeof anchor;access:Awaited<ReturnType<typeof resolveDashboardReadAccess>>}[]=[]
  for(const branch of initial.branches){
    const request={...anchor,branchId:branch.id}
    try{
      const access=await resolveDashboardReadAccess(context,request)
      if(!same(actor,access.actor))throw new RpcFault('ACCESS_DENIED')
      if(hasInvoiceAnalyticsAccess(access)){allowed.push(branch);grants.push({request,access})}
    }catch(error){if(!(error instanceof RpcFault)||error.code!=='ACCESS_DENIED')throw error}
  }
  if(!allowed.some(b=>b.id===query.branchId))throw new RpcFault('ACCESS_DENIED')
  const result=await db.$transaction(async tx=>{
    const actual=await requireDashboardActiveBranch(tx,actor,anchor)
    const branches=await tx.branch.findMany({where,select:{id:true,name:true},orderBy:{id:'asc'},take:21})
    if(JSON.stringify(branches)!==JSON.stringify(initial.branches)||actual.timeZone!==initial.anchor.timeZone)throw new RpcFault('CONFLICT')
    const now=new Date()
    try{return await readInvoiceAnalytics(tx,{actor,query,period:resolveDashboardPeriod(query.period,actual.timeZone,now),branches:allowed,laborOnly:true,now})}
    catch(error){if(error instanceof DashboardPeriodError)throw new RpcFault(error.reason==='INVALID_PERIOD'?'INVALID_PAYLOAD':'UNAVAILABLE');throw error}
  },{timeout:45000})
  if(!same(actor,await grant()))throw new RpcFault('ACCESS_DENIED')
  for(const {request,access} of grants)await requireUnchangedDashboardReadAccess(context,request,access)
  await requireDashboardCurrentSession(context,actor)
  return result
}
