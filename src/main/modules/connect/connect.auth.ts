// src/main/modules/connect/connect.auth.ts
import { authSessionService } from '../auth/auth.session'
import { AuthFault } from '../auth/auth.security'
import { authorizeWorkspaceContext } from '../auth/auth.authorization'
import { assertCurrentOwner } from '../backup/backup.access'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { matchesConnectSession, type ConnectSession } from './connect.session'

// Remote/background operations do not pass through the RPC authorizer.
// Retain current session/license/owner checks; only coalesce simultaneous checks.
const pending=new WeakMap<ConnectSession,Promise<void>>()
async function check(binding:ConnectSession):Promise<void>{
  if(isRecoveryPending())throw new RpcFault('BUSY')
  try{
    const actor=await authSessionService.requireAuthenticatedPassive(binding.senderId)
    if(!matchesConnectSession(binding,binding.senderId,actor))throw new RpcFault('CONNECT_SESSION_INVALID')
    try{await authorizeWorkspaceContext(actor)}catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')throw new RpcFault('CONNECT_WORKSPACE_DENIED');throw error}
    try{assertCurrentOwner(actor.tenantId,actor.userId)}
    catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')throw new RpcFault('CONNECT_OWNER_REQUIRED');throw error}
    // Re-check binding after the asynchronous workspace validation.
    const current=await authSessionService.requireAuthenticatedPassive(binding.senderId)
    if(isRecoveryPending())throw new RpcFault('BUSY')
    if(!matchesConnectSession(binding,binding.senderId,current))throw new RpcFault('CONNECT_SESSION_INVALID')
  }catch(error){
    if(error instanceof AuthFault)throw new RpcFault('CONNECT_SESSION_INVALID')
    throw error
  }
}
export function assertConnectSession(binding:ConnectSession):Promise<void>{
  const existing=pending.get(binding);if(existing)return existing
  const task=check(binding);pending.set(binding,task)
  void task.then(()=>{if(pending.get(binding)===task)pending.delete(binding)},()=>{if(pending.get(binding)===task)pending.delete(binding)})
  return task
}
