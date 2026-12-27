import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { isInvoiceAnalyticsResult } from '../../../shared/contracts/invoice-analytics'
import { authorizePartiesOperation,PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { readDashboardLabor,hasInvoiceAnalyticsAccess } from './dashboard-labor.service'
import { resolveDashboardReadAccess } from './dashboard.service'
import { analyticsQuery,analyticsDocument } from '../reporting/reporting.print-document'
/** Cross-branch print artifacts require full current access to every active branch in the legal entity.
 * This intentionally refuses a partial dashboard selection instead of exposing an old multi-branch PDF. */
async function read(ctx:RpcContext,s:PrintSource){
 const q=analyticsQuery(s,false)
 const a=await authorizePartiesOperation(ctx,PARTIES_PERMISSIONS.SENSITIVE_VIEW)
 const db=await connectDatabase()
 const branches=await db.branch.findMany({where:{tenantId:a.tenantId,legalEntityId:q.legalEntityId,status:'ACTIVE',archivedAt:null},select:{id:true},orderBy:{id:'asc'},take:21})
 if(!branches.length||branches.length>20||!branches.some(b=>b.id===q.branchId))throw new RpcFault('ACCESS_DENIED')
 for(const b of branches){const access=await resolveDashboardReadAccess(ctx,{legalEntityId:q.legalEntityId,branchId:b.id,period:q.period});if(!hasInvoiceAnalyticsAccess(access)||access.actor.tenantId!==a.tenantId||access.actor.sessionId!==a.sessionId||access.actor.userId!==a.userId)throw new RpcFault('ACCESS_DENIED')}
 const r=await readDashboardLabor(ctx,q)
 if(!isInvoiceAnalyticsResult(r,q)||r.branchCount!==branches.length||r.rows.some(x=>!branches.some(b=>b.id===x.branchId)))throw new RpcFault('CONFLICT')
 return {q,r}
}
const provider:PrintProvider={type:'dashboard.labor',async authorize(ctx,s){await read(ctx,s)},async load(ctx,s,settings){const {q,r}=await read(ctx,s);return analyticsDocument(settings.locale,q,r)}}
export default provider
