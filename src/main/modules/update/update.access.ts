// src/main/modules/update/update.access.ts
import { app } from 'electron'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { assertCurrentOwner } from '../backup/backup.access'
import { authSessionService } from '../auth/auth.session'
export async function authorizeUpdate(ctx: RpcContext) {
  if (!app.isPackaged || process.platform !== 'win32')
    throw new RpcFault('UPDATE_UNAVAILABLE')
  const p = ctx.principal
  const user = await authSessionService.requireAuthenticatedPassive(
    ctx.senderId,
  )
  if (
    p.kind !== 'session' ||
    user.mustChangePassword ||
    p.sessionId !== user.sessionId ||
    p.tenantId !== user.tenantId ||
    p.deviceId !== user.deviceId ||
    p.userId !== user.userId
  )
    throw new RpcFault('ACCESS_DENIED')
  assertCurrentOwner(p.tenantId, p.userId)
}
