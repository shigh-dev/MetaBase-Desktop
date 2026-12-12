import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService, type AuthenticatedContext } from '../auth/auth.session'
import { AuthFault, enforceAuthRateLimit, isCredentialLocked, recordFailedPassword, verifyPassword, withAccountLock } from '../auth/auth.security'
import { normalizeAuthUsername } from '../../../shared/contracts/auth'

export async function profileActor(context: RpcContext): Promise<AuthenticatedContext> {
  const p = context.principal
  if (p.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
  const actor = await authSessionService.requireAuthenticated(context.senderId).catch(() => { throw new RpcFault('AUTH_REQUIRED') })
  if (actor.userId !== p.userId || actor.tenantId !== p.tenantId || actor.deviceId !== p.deviceId || actor.sessionId !== p.sessionId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  return actor
}
export async function assertProfileSession(tx: Prisma.TransactionClient, actor: AuthenticatedContext): Promise<void> {
  const now = new Date()
  const session = await tx.userSession.findFirst({ where: {
    id: actor.sessionId, userId: actor.userId, tenantId: actor.tenantId, deviceId: actor.deviceId,
    status: 'ACTIVE', revokedAt: null, compromisedAt: null, credentialVersion: actor.credentialVersion,
    absoluteExpiresAt: { gt: now }, accessExpiresAt: { gt: now }
  }, select: { id: true } })
  const user = await tx.user.findUnique({ where: { id: actor.userId }, select: {
    status: true, lockedUntil: true, credential: { select: { status: true, revokedAt: true, credentialVersion: true, lockedUntil: true, mustChangePassword: true, passwordExpiresAt: true } },
    memberships: { where: { id: actor.membershipId, tenantId: actor.tenantId, status: 'ACTIVE', archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true }, take: 1 }
  } })
  const tenant = await tx.tenant.findUnique({ where: { id: actor.tenantId }, select: { status: true, archivedAt: true } })
  const settings = await tx.tenantSettings.findUnique({ where: { tenantId: actor.tenantId }, select: { requireMfaForAdministrators: true } })
  if (!tenant || tenant.status !== 'ACTIVE' || tenant.archivedAt || !settings || (settings.requireMfaForAdministrators && !actor.mfaSatisfied)) throw new RpcFault('ACCESS_DENIED')
  const c = user?.credential
  if (!session || !user || user.status !== 'ACTIVE' || !c || c.status !== 'ACTIVE' || c.revokedAt || c.credentialVersion !== actor.credentialVersion || c.mustChangePassword || (c.passwordExpiresAt && c.passwordExpiresAt <= now) || isCredentialLocked(user.lockedUntil,c.lockedUntil,now) || user.memberships.length !== 1) throw new RpcFault('AUTH_REQUIRED')
}
export async function withProfilePassword<T>(context: RpcContext, actor: AuthenticatedContext, password: string | null, action: (hash: string) => Promise<T>): Promise<T> {
  if (!password) throw new RpcFault('AUTH_REQUIRED')
  const username = normalizeAuthUsername(actor.username)
  try {
    enforceAuthRateLimit(context.senderId, username)
    return await withAccountLock(username, async () => {
      await profileActor(context)
      const db = await connectDatabase()
      const user = await db.user.findUnique({ where: { id: actor.userId }, select: { lockedUntil: true, credential: true } })
      const c = user?.credential
      if (!user || !c || c.status !== 'ACTIVE' || c.revokedAt || c.hashAlgorithm !== 'ARGON2ID' || c.credentialVersion !== actor.credentialVersion || isCredentialLocked(user.lockedUntil,c.lockedUntil)) throw new RpcFault('AUTH_REQUIRED')
      if (!await verifyPassword(password,c.passwordHash)) {
        await db.$transaction(async tx => {
          await assertProfileSession(tx,actor)
          await recordFailedPassword(tx,actor.userId)
        })
        throw new RpcFault('AUTH_REQUIRED')
      }
      return action(c.passwordHash)
    })
  } catch (error) {
    if (error instanceof AuthFault) throw new RpcFault(error.code === 'RATE_LIMITED' || error.code === 'ACCOUNT_LOCKED' ? 'RATE_LIMITED' : 'AUTH_REQUIRED')
    throw error
  }
}
