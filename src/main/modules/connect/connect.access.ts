// src/main/modules/connect/connect.access.ts
import { backupActor, assertCurrentOwner } from '../backup/backup.access'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService, type AuthenticatedContext } from '../auth/auth.session'
import { authorizeWorkspaceContext } from '../auth/auth.authorization'
import { bindConnectSession, matchesConnectSession } from './connect.session'
// Reuse the existing owner + password verifier, including its rate limiter and MFA policy.
export async function connectActor(ctx:RpcContext,password?:string):Promise<AuthenticatedContext> {
  if(isRecoveryPending()) throw new RpcFault('BUSY')
  const actor=await backupActor(ctx,password)
  if(isRecoveryPending()) throw new RpcFault('BUSY')
  return actor
}

export async function connectStatusActor(ctx:RpcContext):Promise<AuthenticatedContext> {
  if(isRecoveryPending())throw new RpcFault('BUSY')
  const p=ctx.principal
  if(p.kind!=='session')throw new RpcFault('AUTH_REQUIRED')
  const actor=await authSessionService.requireAuthenticatedPassive(ctx.senderId)
  if(actor.mustChangePassword||actor.userId!==p.userId||actor.tenantId!==p.tenantId||actor.deviceId!==p.deviceId||actor.sessionId!==p.sessionId)throw new RpcFault('ACCESS_DENIED')
  await authorizeWorkspaceContext(actor)
  assertCurrentOwner(actor.tenantId,actor.userId)
  const current=await authSessionService.requireAuthenticatedPassive(ctx.senderId)
  if(isRecoveryPending()||!matchesConnectSession(bindConnectSession(ctx.senderId,actor),ctx.senderId,current))throw new RpcFault('ACCESS_DENIED')
  return current
}
