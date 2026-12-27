import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { isPartyAnalyticsResult } from '../../../shared/contracts/party-analytics'
import { authorizePartiesOperation,PARTIES_PERMISSIONS } from './parties.permissions'
import { partiesService } from './parties.service'
import { readPartyAnalytics } from './parties.analytics.service'
import { analyticsQuery,analyticsDocument } from '../reporting/reporting.print-document'
async function read(ctx:RpcContext,s:PrintSource){
 const q=analyticsQuery(s,true)
 await authorizePartiesOperation(ctx,PARTIES_PERMISSIONS.SENSITIVE_VIEW)
 const p=await partiesService.get(ctx,{partyId:q.partyId})
 if(!p)throw new RpcFault('ACCESS_DENIED')
 const r=await readPartyAnalytics(ctx,q)
 if(!isPartyAnalyticsResult(r,q))throw new RpcFault('CONFLICT')
 return {q,r,p}
}
const provider:PrintProvider={type:'parties.analytics',async authorize(ctx,s){await read(ctx,s)},async load(ctx,s,settings){const {q,r,p}=await read(ctx,s);return analyticsDocument(settings.locale,q,r,{name:p.displayName,code:p.code,result:r})}}
export default provider
