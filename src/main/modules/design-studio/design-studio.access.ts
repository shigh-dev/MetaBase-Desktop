import type { RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation,type AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { connectDatabase } from '../../database/client'
import { requireReportingActiveScope } from '../reporting/reporting.scope'
import { STUDIO_PERMISSIONS as P,type StudioScope } from '../../../shared/contracts/design-studio/design-studio'
export type StudioActor=AuthorizedFeatureActor
export async function authorizeStudio(ctx:RpcContext,scope:StudioScope):Promise<StudioActor>{
  const gate=await authorizeFeatureOperation(ctx,P.ACCESS)
  const actor=await authorizeFeatureOperation(ctx,P.MANAGE,{scope:'BRANCH',legalEntityId:scope.legalEntityId,branchId:scope.branchId})
  if(actor.userId!==gate.userId||actor.membershipId!==gate.membershipId||actor.sessionId!==gate.sessionId||actor.tenantId!==gate.tenantId||actor.deviceId!==gate.deviceId)throw new RpcFault('ACCESS_DENIED')
  const db=await connectDatabase()
  await db.$transaction(tx=>requireReportingActiveScope(tx,actor,scope))
  return actor
}
