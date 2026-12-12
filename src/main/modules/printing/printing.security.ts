import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import { authorizeWorkspaceContext } from '../auth/auth.authorization'
export async function printingActor(ctx:RpcContext) {
  const p=ctx.principal
  if(p.kind!=='session')throw new RpcFault('AUTH_REQUIRED')
  const a=await authSessionService.requireAuthenticated(ctx.senderId).catch(()=>{throw new RpcFault('AUTH_REQUIRED')})
  if(a.mustChangePassword||a.userId!==p.userId||a.tenantId!==p.tenantId||a.deviceId!==p.deviceId||a.sessionId!==p.sessionId)throw new RpcFault('ACCESS_DENIED')
  await authorizeWorkspaceContext(a)
  return a
}
export async function printingContext(senderId:number):Promise<RpcContext>{
  const a=await authSessionService.requireAuthenticated(senderId).catch(()=>{throw new RpcFault('AUTH_REQUIRED')})
  return {requestId:'printing-binary',method:'printing.preview',senderId,principal:{kind:'session',userId:a.userId,tenantId:a.tenantId,deviceId:a.deviceId,sessionId:a.sessionId}}
}
