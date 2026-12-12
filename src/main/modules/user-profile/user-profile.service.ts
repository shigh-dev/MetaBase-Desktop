import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { normalizeAuthUsername } from '../../../shared/contracts/auth'
import type { UserProfileRecord, UserProfileUpdateRequest } from '../../../shared/contracts/user-profile/user-profile'
import { assertProfileSession, profileActor, withProfilePassword } from './user-profile.security'
import { resetFailedPassword } from '../auth/auth.security'

const profileSelect = { id: true, status: true, archivedAt: true, version: true, displayName: true, firstName: true, lastName: true, bio: true,
  avatarMediaAssetId: true, coverMediaAssetId: true, avatarRevision: true, coverRevision: true } as const
const userSelect = { id: true, username: true, email: true, phoneE164: true, status: true, version: true, createdAt: true, lastLoginAt: true, profile: { select: profileSelect } } as const

type ProfileUser = Prisma.UserGetPayload<{ select: typeof userSelect }>
function toRecord(user: ProfileUser): UserProfileRecord {
  if (user.status !== 'ACTIVE' || !user.username || (user.profile && (user.profile.archivedAt || user.profile.status === 'ARCHIVED'))) throw new RpcFault('ACCESS_DENIED')
  const p = user.profile
  return { userId: user.id, username: user.username, email: user.email, phoneE164: user.phoneE164,
    firstName: p?.firstName ?? null, lastName: p?.lastName ?? null, displayName: p?.displayName ?? user.username,
    bio: p?.bio ?? null, avatarRevision: p?.avatarRevision ?? 0, coverRevision: p?.coverRevision ?? 0,
    hasAvatar: !!p?.avatarMediaAssetId, hasCover: !!p?.coverMediaAssetId,
    userVersion: user.version, profileVersion: p?.version ?? 0, status: user.status,
    createdAt: user.createdAt.toISOString(), lastLoginAt: user.lastLoginAt?.toISOString() ?? null }
}
export async function profileForMutation(tx: Prisma.TransactionClient, userId: string, expectedVersion: number) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { username: true, profile: { select: profileSelect } } })
  if (!user?.username) throw new RpcFault('ACCESS_DENIED')
  if (user.profile) {
    if (user.profile.status === 'ARCHIVED' || user.profile.archivedAt) throw new RpcFault('ACCESS_DENIED')
    if (user.profile.version !== expectedVersion) throw new RpcFault('CONFLICT')
    return user.profile
  }
  if (expectedVersion !== 0) throw new RpcFault('CONFLICT')
  return tx.userProfile.create({ data: { userId, displayName: user.username }, select: profileSelect })
}
export const userProfileService = {
  async get(context: RpcContext): Promise<UserProfileRecord> {
    const actor = await profileActor(context)
    const db = await connectDatabase()
    const user = await db.user.findUnique({ where: { id: actor.userId }, select: userSelect })
    if (!user) throw new RpcFault('AUTH_REQUIRED')
    await profileActor(context)
    return toRecord(user)
  },
  async update(context: RpcContext, request: UserProfileUpdateRequest): Promise<UserProfileRecord> {
    const actor = await profileActor(context)
    const db = await connectDatabase()
    const original = await db.user.findUnique({ where: { id: actor.userId }, select: userSelect })
    if (!original) throw new RpcFault('AUTH_REQUIRED')
    toRecord(original)
    const email = request.email?.toLowerCase() ?? null
    const usernameChanged = request.username !== original.username
    const emailChanged = email !== (original.email?.toLowerCase() ?? null)
    const phoneChanged = request.phoneE164 !== original.phoneE164
    const sensitive = usernameChanged || emailChanged || phoneChanged
    const save = async (hash: string | null): Promise<UserProfileRecord> => {
      await profileActor(context)
      try {
        return await db.$transaction(async tx => {
          await assertProfileSession(tx,actor)
          const current = await tx.user.findUnique({ where: { id: actor.userId }, select: userSelect })
          if (!current || current.version !== request.userVersion || current.username !== original.username || current.email !== original.email || current.phoneE164 !== original.phoneE164) throw new RpcFault('CONFLICT')
          if (sensitive) {
            const credential = await tx.userCredential.findUnique({ where: { userId: actor.userId }, select: { passwordHash: true } })
            if (!hash || credential?.passwordHash !== hash) throw new RpcFault('AUTH_REQUIRED')
            const changed = await tx.user.updateMany({ where: { id: actor.userId, version: request.userVersion }, data: {
              ...(usernameChanged ? { username: request.username, usernameNormalized: normalizeAuthUsername(request.username) } : {}),
              ...(emailChanged ? { email, emailNormalized: email, emailVerifiedAt: null } : {}),
              ...(phoneChanged ? { phoneE164: request.phoneE164, phoneVerifiedAt: null } : {}),
              version: { increment: 1 }
            } })
            if (changed.count !== 1) throw new RpcFault('CONFLICT')
            await resetFailedPassword(tx,actor.userId)
            await tx.userSession.updateMany({ where: { userId: actor.userId, id: { not: actor.sessionId }, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date(), revocationReasonCode: 'PROFILE_IDENTITY_CHANGED', revokedBySessionId: actor.sessionId } })
          }
          const p = await profileForMutation(tx,actor.userId,request.profileVersion)
          if (p.firstName !== request.firstName || p.lastName !== request.lastName || p.displayName !== request.displayName || p.bio !== request.bio) {
            const updated = await tx.userProfile.updateMany({ where: { id: p.id, version: p.version }, data: { firstName: request.firstName, lastName: request.lastName, displayName: request.displayName, bio: request.bio, version: { increment: 1 } } })
            if (updated.count !== 1) throw new RpcFault('CONFLICT')
          }
          const result = await tx.user.findUniqueOrThrow({ where: { id: actor.userId }, select: userSelect })
          return toRecord(result)
        })
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && (error.code === 'P2002' || error.code === 'P2034')) throw new RpcFault('CONFLICT')
        throw error
      }
    }
    return sensitive ? withProfilePassword(context,actor,request.currentPassword,save) : save(null)
  }
}
