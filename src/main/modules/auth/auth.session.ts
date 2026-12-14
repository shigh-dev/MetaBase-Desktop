// src/main/modules/auth/auth.session.ts

import {
  createHash,
  randomBytes,
  timingSafeEqual
} from 'node:crypto'
import { connectDatabase } from '../../database/client'
import { requireActiveLicenseWithDevice } from '../license/license.service'
import {
  AUTH_LIMITS
} from '../../../shared/contracts/auth'
import type {
  AuthIdentity,
  AuthLoginResult,
  AuthStatus
} from '../../../shared/contracts/auth'
import { AuthFault } from './auth.security'

interface LocalSession {
  sessionId: string
  userId: string
  tenantId: string
  deviceId: string
  membershipId: string
  secret: Buffer
  locked: boolean
  lastActivityMs: number
}

export interface AuthenticatedContext {
  readonly sessionId: string
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly membershipId: string
  readonly username: string
  readonly credentialVersion: number
  readonly mfaSatisfied: boolean
  readonly mustChangePassword: boolean
}

interface VerifiedSession {
  readonly local: LocalSession
  readonly context: AuthenticatedContext
  readonly view: AuthLoginResult
}

const SESSION_DURATION_MS =
  AUTH_LIMITS.sessionHours * 60 * 60_000

const IDLE_DURATION_MS =
  AUTH_LIMITS.idleMinutes * 60_000

const ACTIVITY_WRITE_INTERVAL_MS = 30_000
const MAX_LOCAL_SESSIONS = 32

function hashSessionSecret(secret: Buffer): string {
  return createHash('sha256')
    .update('metabase-session-v1\0', 'utf8')
    .update(secret)
    .digest('hex')
}

function matchesSessionHash(
  secret: Buffer,
  storedHash: string | null
): boolean {
  if (
    !storedHash ||
    !/^[0-9a-f]{64}$/.test(storedHash)
  ) {
    return false
  }

  const expected = Buffer.from(storedHash, 'hex')
  const actual = Buffer.from(hashSessionSecret(secret), 'hex')

  return timingSafeEqual(expected, actual)
}

function anonymous(): AuthStatus {
  return { state: 'ANONYMOUS' }
}

export class AuthSessionService {
  private readonly sessions = new Map<number, LocalSession>()

  private release(senderId: number): void {
    const current = this.sessions.get(senderId)

    if (current) {
      current.secret.fill(0)
      this.sessions.delete(senderId)
    }
  }

  private async expire(
    senderId: number,
    sessionId: string
  ): Promise<void> {
    this.release(senderId)

    try {
      const prisma = await connectDatabase()

      await prisma.userSession.updateMany({
        where: {
          id: sessionId,
          status: 'ACTIVE'
        },
        data: {
          status: 'EXPIRED'
        }
      })
    } catch {
      // The local secret has already been discarded.
    }
  }

  async start(
    senderId: number,
    identity: AuthIdentity,
    membershipId: string,
    credentialVersion: number
  ): Promise<AuthLoginResult> {
    if (
      !Number.isSafeInteger(senderId) ||
      senderId <= 0 ||
      !membershipId ||
      !Number.isSafeInteger(credentialVersion) ||
      credentialVersion < 1
    ) {
      throw new AuthFault('ACCESS_DENIED')
    }

    const { claims, deviceId } = await requireActiveLicenseWithDevice()

    if (claims.tenantId !== identity.tenantId) {
      throw new AuthFault('ACCESS_DENIED')
    }

    if (deviceId !== identity.deviceId) {
      throw new AuthFault('ACCESS_DENIED')
    }

    if (
      this.sessions.size >= MAX_LOCAL_SESSIONS &&
      !this.sessions.has(senderId)
    ) {
      throw new AuthFault('RATE_LIMITED')
    }

    if (this.sessions.has(senderId)) {
      await this.revoke(senderId)
    }

    const prisma = await connectDatabase()
    const now = new Date()
    const expiresAt = new Date(
      now.getTime() + SESSION_DURATION_MS
    )

    const secret = randomBytes(32)

    try {
      const session = await prisma.userSession.create({
        data: {
          userId: identity.userId,
          tenantId: identity.tenantId,
          deviceId: identity.deviceId,
          sessionType: 'DESKTOP',
          status: 'ACTIVE',
          accessTokenHash: hashSessionSecret(secret),
          refreshTokenHash: null,
          accessExpiresAt: expiresAt,
          refreshExpiresAt: null,
          absoluteExpiresAt: expiresAt,
          credentialVersion,
          mfaSatisfied: false,
          issuedAt: now,
          lastActivityAt: now
        },
        select: {
          id: true
        }
      })

      this.sessions.set(senderId, {
        sessionId: session.id,
        userId: identity.userId,
        tenantId: identity.tenantId,
        deviceId: identity.deviceId,
        membershipId,
        secret,
        locked: false,
        lastActivityMs: now.getTime()
      })

      const verified = await this.resolve(senderId, false)

      if (!verified || verified.view.state !== 'AUTHENTICATED') {
        this.release(senderId)
        throw new AuthFault('AUTH_REQUIRED')
      }

      return verified.view
    } catch (error: unknown) {
      this.release(senderId)
      secret.fill(0)
      throw error
    }
  }

  private async resolve(
    senderId: number,
    touch: boolean
  ): Promise<VerifiedSession | null> {
    const local = this.sessions.get(senderId)

    if (!local) {
      return null
    }

    const { claims, deviceId } = await requireActiveLicenseWithDevice()

    if (claims.tenantId !== local.tenantId) {
      this.release(senderId)
      throw new AuthFault('ACCESS_DENIED')
    }

    if (deviceId !== local.deviceId) {
      this.release(senderId)
      throw new AuthFault('ACCESS_DENIED')
    }

    const prisma = await connectDatabase()

    const session = await prisma.userSession.findUnique({
      where: { id: local.sessionId },
      select: {
        id: true,
        userId: true,
        tenantId: true,
        deviceId: true,
        status: true,
        accessTokenHash: true,
        accessExpiresAt: true,
        absoluteExpiresAt: true,
        lastActivityAt: true,
        credentialVersion: true,
        mfaSatisfied: true,
        revokedAt: true,
        compromisedAt: true
      }
    })

    if (
      !session ||
      session.status !== 'ACTIVE' ||
      session.revokedAt !== null ||
      session.compromisedAt !== null ||
      session.userId !== local.userId ||
      session.tenantId !== local.tenantId ||
      session.deviceId !== local.deviceId ||
      !matchesSessionHash(
        local.secret,
        session.accessTokenHash
      )
    ) {
      this.release(senderId)
      return null
    }

    const now = Date.now()
    const absoluteExpiry =
      session.absoluteExpiresAt.getTime()

    const accessExpiry =
      session.accessExpiresAt?.getTime() ?? 0

    const lastActivity = Math.max(
      local.lastActivityMs,
      session.lastActivityAt?.getTime() ?? 0
    )

    if (
      now >= absoluteExpiry ||
      now >= accessExpiry ||
      now - lastActivity >= IDLE_DURATION_MS
    ) {
      await this.expire(senderId, session.id)
      return null
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        username: true,
        status: true,
        lockedUntil: true,
        credential: {
          select: {
            status: true,
            credentialVersion: true,
            lockedUntil: true,
            revokedAt: true,
            mustChangePassword: true,
            passwordExpiresAt: true
          }
        },
        memberships: {
          where: {
            tenantId: local.tenantId,
            status: 'ACTIVE'
          },
          take: 1,
          select: {
            id: true,
            status: true,
            archivedAt: true,
            expiresAt: true
          }
        }
      }
    })

    const membership = user?.memberships[0]
    const credential = user?.credential

    if (
      !user ||
      typeof user.username !== 'string' ||
      user.status !== 'ACTIVE' ||
      !credential ||
      credential.status !== 'ACTIVE' ||
      credential.revokedAt !== null ||
      credential.credentialVersion !==
        session.credentialVersion ||
      (user.lockedUntil !== null &&
        user.lockedUntil > new Date(now)) ||
      (credential.lockedUntil !== null &&
        credential.lockedUntil > new Date(now)) ||
      !membership ||
      membership.id !== local.membershipId ||
      membership.archivedAt !== null ||
      (
        membership.expiresAt !== null &&
        membership.expiresAt <= new Date(now)
      )
    ) {
      this.release(senderId)
      return null
    }

    const mustChangePassword =
      credential.mustChangePassword ||
      (
        credential.passwordExpiresAt !== null &&
        credential.passwordExpiresAt <= new Date(now)
      )

    const context: AuthenticatedContext = {
      sessionId: session.id,
      userId: user.id,
      tenantId: local.tenantId,
      deviceId: local.deviceId,
      membershipId: membership.id,
      username: user.username,
      credentialVersion: session.credentialVersion,
      mfaSatisfied: session.mfaSatisfied,
      mustChangePassword
    }

    if (
      touch &&
      !local.locked &&
      !mustChangePassword
    ) {
      if (
        now - session.lastActivityAt.getTime() >=
        ACTIVITY_WRITE_INTERVAL_MS
      ) {
        const updated = await prisma.userSession.updateMany({
          where: {
            id: session.id,
            status: 'ACTIVE',
            credentialVersion:
              session.credentialVersion
          },
          data: {
            lastActivityAt: new Date(now)
          }
        })

        if (updated.count !== 1) {
          this.release(senderId)
          return null
        }
      }

      local.lastActivityMs = now
    }

    const state = local.locked
      ? 'LOCKED' as const
      : 'AUTHENTICATED' as const

    const view: AuthLoginResult = {
      state,
      identity: {
        userId: user.id,
        tenantId: local.tenantId,
        deviceId: local.deviceId,
        username: user.username,
        mustChangePassword
      },
      session: {
        expiresAt: new Date(
          Math.min(absoluteExpiry, accessExpiry)
        ).toISOString(),
        idleExpiresAt: new Date(
          Math.min(
            lastActivity + IDLE_DURATION_MS,
            absoluteExpiry
          )
        ).toISOString()
      }
    }

    return {
      local,
      context,
      view
    }
  }

  async inspect(senderId: number): Promise<AuthStatus> {
    const verified = await this.resolve(senderId, false)

    return verified?.view ?? anonymous()
  }

  async requireAuthenticated(
    senderId: number,
    allowPasswordChange = false
  ): Promise<AuthenticatedContext> {
    const verified = await this.resolve(senderId, true)

    if (!verified) {
      throw new AuthFault('AUTH_REQUIRED')
    }

    if (verified.local.locked) {
      throw new AuthFault('SESSION_LOCKED')
    }

    if (
      verified.context.mustChangePassword &&
      !allowPasswordChange
    ) {
      throw new AuthFault('PASSWORD_CHANGE_REQUIRED')
    }

    return verified.context
  }

  // Network background checks must never extend the local user's idle session.
  async requireAuthenticatedPassive(senderId: number): Promise<AuthenticatedContext> {
    const verified = await this.resolve(senderId, false)
    if (!verified) throw new AuthFault('AUTH_REQUIRED')
    if (verified.local.locked) throw new AuthFault('SESSION_LOCKED')
    if (verified.context.mustChangePassword) throw new AuthFault('PASSWORD_CHANGE_REQUIRED')
    return verified.context
  }

  async lock(senderId: number): Promise<AuthStatus> {
    const verified = await this.resolve(senderId, false)

    if (!verified) {
      throw new AuthFault('AUTH_REQUIRED')
    }

    verified.local.locked = true

    return {
      ...verified.view,
      state: 'LOCKED'
    }
  }

  async unlock(senderId: number): Promise<AuthStatus> {
    const verified = await this.resolve(senderId, false)

    if (!verified) {
      throw new AuthFault('AUTH_REQUIRED')
    }

    if (!verified.local.locked) {
      return verified.view
    }

    verified.local.locked = false
    verified.local.lastActivityMs = Date.now()

    const prisma = await connectDatabase()

    await prisma.userSession.updateMany({
      where: {
        id: verified.context.sessionId,
        status: 'ACTIVE'
      },
      data: {
        lastActivityAt: new Date()
      }
    })

    return this.inspect(senderId)
  }

  async revoke(senderId: number): Promise<void> {
    const local = this.sessions.get(senderId)

    if (!local) {
      return
    }

    const sessionId = local.sessionId

    this.release(senderId)

    const prisma = await connectDatabase()

    await prisma.userSession.updateMany({
      where: {
        id: sessionId,
        status: 'ACTIVE'
      },
      data: {
        status: 'REVOKED',
        revokedAt: new Date()
      }
    })
  }

  clearUserLocalSessions(userId: string): void {
    for (const [senderId, session] of this.sessions) {
      if (session.userId === userId) {
        this.release(senderId)
      }
    }
  }
}

export const authSessionService = new AuthSessionService()