// src/main/modules/connect/connect.auth.ts
import { authSessionService } from '../auth/auth.session'
import { authorizeWorkspaceContext } from '../auth/auth.authorization'
import { assertCurrentOwner } from '../backup/backup.access'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { matchesConnectSession, type ConnectSession } from './connect.session'
export async function assertConnectSession(binding:ConnectSession):Promise<void> {
  if(isRecoveryPending()) throw new RpcFault('BUSY')
  const actor=await authSessionService.requireAuthenticatedPassive(binding.senderId)
  if(!matchesConnectSession(binding,binding.senderId,actor)) throw new RpcFault('ACCESS_DENIED')
  await authorizeWorkspaceContext(actor)
  assertCurrentOwner(actor.tenantId,actor.userId)
  const current=await authSessionService.requireAuthenticatedPassive(binding.senderId)
  if(isRecoveryPending() || !matchesConnectSession(binding,binding.senderId,current)) throw new RpcFault('ACCESS_DENIED')
}
