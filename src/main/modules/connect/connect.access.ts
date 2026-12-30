// src/main/modules/connect/connect.access.ts
import { backupActor, assertCurrentOwner } from '../backup/backup.access'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService, type AuthenticatedContext } from '../auth/auth.session'
import { AuthFault } from '../auth/auth.security'

// The RPC authorizer already validates workspace/license; do not repeat the backup
// password workflow for ordinary connection actions. Owner authority is still mandatory.
export async function connectActor(ctx:RpcContext,password?:string):Promise<AuthenticatedContext> {
  if(isRecoveryPending())throw new RpcFault('BUSY')
  if(password!==undefined){
    // Sensitive data grant/revocation retains step-up authentication.
    try{const actor=await backupActor(ctx,password);if(isRecoveryPending())throw new RpcFault('BUSY');return actor}
    catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')throw new RpcFault('CONNECT_REAUTH_REQUIRED');throw error}
  }
  const p=ctx.principal
  if(p.kind!=='session')throw new RpcFault('AUTH_REQUIRED')
  let actor:AuthenticatedContext
  try{actor=await authSessionService.requireAuthenticatedPassive(ctx.senderId)}
  catch(error){if(error instanceof AuthFault)throw new RpcFault('CONNECT_SESSION_INVALID');throw error}
  if(actor.mustChangePassword||actor.userId!==p.userId||actor.tenantId!==p.tenantId||actor.deviceId!==p.deviceId||actor.sessionId!==p.sessionId)throw new RpcFault('CONNECT_SESSION_INVALID')
  try{assertCurrentOwner(actor.tenantId,actor.userId)}
  catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')throw new RpcFault('CONNECT_OWNER_REQUIRED');throw error}
  if(isRecoveryPending())throw new RpcFault('BUSY')
  return actor
}

export const connectStatusActor=connectActor
