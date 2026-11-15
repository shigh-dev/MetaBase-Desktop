// src/main/modules/auth/auth.service.ts

import { connectDatabase } from '../../database/client'
import { requireActiveLicense } from '../license/license.service'
import { getExistingInstallationIdentity } from '../registration/registration.security'
import {
  isAuthChangePasswordRequest,
  isAuthLoginRequest,
  isAuthUnlockRequest,
  normalizeAuthUsername
} from '../../../shared/contracts/auth'
import type {
  AuthChangePasswordRequest,
  AuthIdentity,
  AuthLoginRequest,
  AuthLoginResult,
  AuthLogoutResult,
  AuthPasswordChangeResult,
  AuthStatus,
  AuthUnlockRequest
} from '../../../shared/contracts/auth'
import {
  AuthFault,
  enforceAuthRateLimit,
  hashNewPassword,
  isCredentialLocked,
  recordFailedPassword,
  resetFailedPassword,
  verifyPassword,
  withAccountLock
} from './auth.security'
import {
  authSessionService
} from './auth.session'

export class AuthService {
  async login(
    senderId: number,
    request: AuthLoginRequest
  ): Promise<AuthLoginResult> {
    if (!isAuthLoginRequest(request)) {
      throw new AuthFault('INVALID_CREDENTIALS')
    }

    const username = normalizeAuthUsername(request.username)

    enforceAuthRateLimit(senderId, username)

    return withAccountLock(username, async () => {
      const license = await requireActiveLicense()
      const prisma = await connectDatabase()

      const user = await prisma.user.findUnique({
        where: {
          usernameNormalized: username
        },
        include: {
          credential: true,
          memberships: {
            where: {
              tenantId: license.tenantId,
              status: 'ACTIVE'
            },
            take: 1
          }
        }
      })

      const credential = user?.credential
      const membership = user?.memberships[0]
      const now = new Date()

      const eligible =
        user !== null &&
        user.status === 'ACTIVE' &&
        credential !== null &&
        credential !== undefined &&
        credential.status === 'ACTIVE' &&
        credential.revokedAt === null &&
        credential.hashAlgorithm === 'ARGON2ID' &&
        membership !== undefined &&
        membership.archivedAt === null &&
        (
          membership.expiresAt === null ||
          membership.expiresAt > now
        )

      const locked = user && credential
        ? isCredentialLocked(
            user.lockedUntil,
            credential.lockedUntil,
            now
          )
        : false

      const storedHash =
        eligible && !locked && credential
          ? credential.passwordHash
          : null

      const passwordValid = await verifyPassword(
        request.password,
        storedHash
      )

      if (
        !eligible ||
        locked ||
        !passwordValid ||
        !user ||
        !credential ||
        !membership
      ) {
        if (
          eligible &&
          !locked &&
          user &&
          credential
        ) {
          await prisma.$transaction(async (tx) => {
            await recordFailedPassword(tx, user.id)
          })
        }

        throw new AuthFault('INVALID_CREDENTIALS')
      }

      const installation =
        await getExistingInstallationIdentity()

      const identity: AuthIdentity = {
        userId: user.id,
        tenantId: license.tenantId,
        deviceId: installation.deviceId,
        username: user.username ?? username,
        mustChangePassword:
          credential.mustChangePassword ||
          (
            credential.passwordExpiresAt !== null &&
            credential.passwordExpiresAt <= now
          )
      }

      await prisma.$transaction(async (tx) => {
        await resetFailedPassword(tx, user.id)

        await tx.user.update({
          where: { id: user.id },
          data: {
            lastLoginAt: now,
            lastActiveAt: now
          }
        })
      })

      return authSessionService.start(
        senderId,
        identity,
        membership.id,
        credential.credentialVersion
      )
    })
  }

  async status(senderId: number): Promise<AuthStatus> {
    await requireActiveLicense()

    return authSessionService.inspect(senderId)
  }

  async lock(senderId: number): Promise<AuthStatus> {
    return authSessionService.lock(senderId)
  }

  async unlock(
    senderId: number,
    request: AuthUnlockRequest
  ): Promise<AuthStatus> {
    if (!isAuthUnlockRequest(request)) {
      throw new AuthFault('INVALID_CREDENTIALS')
    }

    const status = await authSessionService.inspect(senderId)

    if (status.state !== 'LOCKED') {
      throw new AuthFault('AUTH_REQUIRED')
    }

    const username = normalizeAuthUsername(
      status.identity.username
    )

    enforceAuthRateLimit(senderId, username)

    return withAccountLock(username, async () => {
      const prisma = await connectDatabase()

      const user = await prisma.user.findUnique({
        where: {
          id: status.identity.userId
        },
        include: {
          credential: true
        }
      })

      const credential = user?.credential
      const now = new Date()

      const eligible =
        user !== null &&
        user.status === 'ACTIVE' &&
        credential !== null &&
        credential !== undefined &&
        credential.status === 'ACTIVE' &&
        credential.revokedAt === null &&
        credential.hashAlgorithm === 'ARGON2ID'

      const locked = user && credential
        ? isCredentialLocked(
            user.lockedUntil,
            credential.lockedUntil,
            now
          )
        : false

      const valid = await verifyPassword(
        request.password,
        eligible && !locked && credential
          ? credential.passwordHash
          : null
      )

      if (
        !eligible ||
        !valid ||
        locked ||
        !user ||
        !credential
      ) {
        if (eligible && !locked && user) {
          await prisma.$transaction(async (tx) => {
            await recordFailedPassword(tx, user.id)
          })
        }

        throw new AuthFault('INVALID_CREDENTIALS')
      }

      await prisma.$transaction(async (tx) => {
        await resetFailedPassword(tx, user.id)
      })

      const result = await authSessionService.unlock(
        senderId
      )

      if (result.state !== 'AUTHENTICATED') {
        throw new AuthFault('AUTH_REQUIRED')
      }

      return result
    })
  }

  async logout(
    senderId: number
  ): Promise<AuthLogoutResult> {
    await authSessionService.revoke(senderId)

    return {
      state: 'ANONYMOUS'
    }
  }

  async changePassword(
    senderId: number,
    request: AuthChangePasswordRequest
  ): Promise<AuthPasswordChangeResult> {
    if (!isAuthChangePasswordRequest(request)) {
      throw new AuthFault('INVALID_CREDENTIALS')
    }

    const context = await authSessionService.requireAuthenticated(
      senderId,
      true
    )

    const username = normalizeAuthUsername(
      context.username
    )

    enforceAuthRateLimit(senderId, username)

    return withAccountLock(username, async () => {
      const prisma = await connectDatabase()

      const credential = await prisma.userCredential.findUnique({
        where: {
          userId: context.userId
        }
      })

      if (
        !credential ||
        credential.status !== 'ACTIVE' ||
        credential.revokedAt !== null ||
        credential.hashAlgorithm !== 'ARGON2ID' ||
        credential.credentialVersion !==
          context.credentialVersion
      ) {
        throw new AuthFault('AUTH_REQUIRED')
      }

      const validCurrentPassword = await verifyPassword(
        request.currentPassword,
        credential.passwordHash
      )

      if (!validCurrentPassword) {
        await prisma.$transaction(async (tx) => {
          await recordFailedPassword(
            tx,
            context.userId
          )
        })

        throw new AuthFault('INVALID_CREDENTIALS')
      }

      if (
        request.currentPassword === request.newPassword
      ) {
        throw new AuthFault('INVALID_CREDENTIALS')
      }

      const newHash = await hashNewPassword(
        request.newPassword,
        username
      )

      const now = new Date()

      await prisma.$transaction(async (tx) => {
        const updated = await tx.userCredential.updateMany({
          where: {
            userId: context.userId,
            status: 'ACTIVE',
            credentialVersion:
              context.credentialVersion
          },
          data: {
            passwordHash: newHash,
            hashAlgorithm: 'ARGON2ID',
            hashParameters: {
              memoryCostKiB: 65_536,
              timeCost: 3,
              parallelism: 1,
              hashLength: 32
            },
            credentialVersion: {
              increment: 1
            },
            passwordChangedAt: now,
            passwordSetAt: now,
            passwordExpiresAt: null,
            mustChangePassword: false,
            failedAttemptCount: 0,
            lockedUntil: null,
            lastVerifiedAt: now
          }
        })

        if (updated.count !== 1) {
          throw new AuthFault('AUTH_REQUIRED')
        }

        await tx.user.update({
          where: {
            id: context.userId
          },
          data: {
            failedLoginCount: 0,
            lockedUntil: null
          }
        })

        await tx.userSession.updateMany({
          where: {
            userId: context.userId,
            status: 'ACTIVE'
          },
          data: {
            status: 'REVOKED',
            revokedAt: now
          }
        })
      })

      authSessionService.clearUserLocalSessions(
        context.userId
      )

      return {
        state: 'ANONYMOUS'
      }
    })
  }
}

export const authService = new AuthService()