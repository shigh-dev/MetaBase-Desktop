// src/main/modules/bootstrap/bootstrap.service.ts

import {
  BOOTSTRAP_CONTRACT_VERSION
} from '../../../shared/contracts/bootstrap'
import type {
  BootstrapStatus
} from '../../../shared/contracts/bootstrap'
import {
  connectDatabase,
  DatabaseStartupError
} from '../../database/client'
import { DatabasePathError } from '../../database/paths'
import { InstallationStateError, isEmptyInstallation } from '../../database/installation-state'
import { isRegistrationSealed } from '../registration/registration.security'

type Database = Awaited<ReturnType<typeof connectDatabase>>

export interface TrustedDeviceIdentity {
  readonly deviceId: string
  readonly tenantId: string
}

export interface VerifiedSessionIdentity {
  readonly sessionId: string
  readonly userId: string
  readonly deviceId: string
  readonly tenantId: string
}

export interface BootstrapIdentityResolver {
  getTrustedDevice(): Promise<TrustedDeviceIdentity | null>
  getVerifiedSession(): Promise<VerifiedSessionIdentity | null>
}

const lockedIdentityResolver: BootstrapIdentityResolver = {
  async getTrustedDevice() {
    return null
  },

  async getVerifiedSession() {
    return null
  }
}

function baseStatus(): {
  contractVersion: typeof BOOTSTRAP_CONTRACT_VERSION
  checkedAt: string
} {
  return {
    contractVersion: BOOTSTRAP_CONTRACT_VERSION,
    checkedAt: new Date().toISOString()
  }
}

function blocked(
  reason: Extract<BootstrapStatus, { state: 'BLOCKED' }>['reason']
): BootstrapStatus {
  return {
    ...baseStatus(),
    state: 'BLOCKED',
    reason
  }
}

export class BootstrapService {
  constructor(
    private readonly identityResolver: BootstrapIdentityResolver =
      lockedIdentityResolver
  ) {}

  async getStatus(): Promise<BootstrapStatus> {
    try {
      const prisma = await connectDatabase()
      return await this.inspect(prisma)
    } catch (error: unknown) {
      if (error instanceof InstallationStateError) return blocked('INVALID_LOCAL_STATE')

      if (error instanceof Error && error.message.startsWith('DATABASE_MIGRATION_')) return blocked('DATABASE_MIGRATION_REQUIRED')

      if (error instanceof DatabasePathError) {
        if (
          error.code === 'DATABASE_INVALID_FILE' ||
          error.code === 'DATABASE_UNSAFE_DIRECTORY'
        ) {
          return blocked('DATABASE_INTEGRITY_FAILED')
        }

        return blocked('DATABASE_UNAVAILABLE')
      }

      if (error instanceof DatabaseStartupError) {
        if (error.code === 'DATABASE_MIGRATION_REQUIRED') {
          return blocked('DATABASE_MIGRATION_REQUIRED')
        }

        return blocked('DATABASE_INTEGRITY_FAILED')
      }

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error.code === 'P2021' || error.code === 'P2022')
      ) {
        return blocked('DATABASE_MIGRATION_REQUIRED')
      }

      console.error('[MetaBase] Bootstrap inspection failed:', error)

      return blocked('DATABASE_UNAVAILABLE')
    }
  }

  private async inspect(prisma: Database): Promise<BootstrapStatus> {
    const tenants = await prisma.tenant.findMany({
      select: {
        id: true,
        status: true
      }
    })

    if (tenants.length === 0) {
      if (!(await prisma.$transaction(tx => isEmptyInstallation(tx))) || await isRegistrationSealed()) {
        return blocked('INVALID_LOCAL_STATE')
      }

      return {
        ...baseStatus(),
        state: 'SETUP_REQUIRED',
        reason: 'NEW_INSTALLATION'
      }
    }

    if (tenants.some((tenant) => tenant.status === 'PROVISIONING')) {
      return blocked('INVALID_LOCAL_STATE')
    }

    const activeTenants = tenants.filter(
      (tenant) => tenant.status === 'ACTIVE'
    )

    if (activeTenants.length === 0) {
      return blocked('TENANT_INACTIVE')
    }

    const activeTenantIds = activeTenants.map((tenant) => tenant.id)

    const administrator = await prisma.userMembership.findFirst({
      where: {
        tenantId: {
          in: activeTenantIds
        },
        status: 'ACTIVE',
        user: {
          is: {
            status: 'ACTIVE',
            credential: {
              is: {
                status: 'ACTIVE'
              }
            }
          }
        },
        roleAssignments: {
          some: {
            status: 'ACTIVE',
            scope: 'TENANT',
            role: {
              is: {
                status: 'ACTIVE',
                isSystemProtected: true
              }
            }
          }
        }
      },
      select: {
        id: true
      }
    })

    if (!administrator) {
      return blocked('INVALID_LOCAL_STATE')
    }

    const activeBranch = await prisma.branch.findFirst({
      where: {
        tenantId: {
          in: activeTenantIds
        },
        status: 'ACTIVE',
        legalEntity: {
          is: {
            status: 'ACTIVE'
          }
        }
      },
      select: {
        id: true
      }
    })

    if (!activeBranch) {
      return blocked('INVALID_LOCAL_STATE')
    }

    const trustedDevice = await this.identityResolver.getTrustedDevice()

    if (!trustedDevice) {
      return {
        ...baseStatus(),
        state: 'DEVICE_ENROLLMENT_REQUIRED',
        reason: 'DEVICE_UNREGISTERED'
      }
    }

    if (
      !activeTenantIds.includes(trustedDevice.tenantId)
    ) {
      return blocked('TENANT_INACTIVE')
    }

    const device = await prisma.device.findFirst({
      where: {
        id: trustedDevice.deviceId,
        tenantId: trustedDevice.tenantId
      },
      select: {
        id: true,
        tenantId: true,
        status: true,
        trustStatus: true,
        requiresReauthentication: true
      }
    })

    if (!device) {
      return {
        ...baseStatus(),
        state: 'DEVICE_ENROLLMENT_REQUIRED',
        reason: 'DEVICE_UNREGISTERED'
      }
    }

    if (device.trustStatus === 'COMPROMISED') {
      return blocked('DEVICE_COMPROMISED')
    }

    if (
      device.status === 'REVOKED' ||
      device.status === 'LOST' ||
      device.status === 'RETIRED' ||
      device.status === 'SUSPENDED'
    ) {
      return blocked('DEVICE_REVOKED')
    }

    if (
      device.status !== 'ACTIVE' ||
      device.trustStatus !== 'VERIFIED'
    ) {
      return {
        ...baseStatus(),
        state: 'DEVICE_ENROLLMENT_REQUIRED',
        reason: 'DEVICE_PENDING_APPROVAL'
      }
    }

    if (device.requiresReauthentication) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_LOCKED'
      }
    }

    const verifiedSession =
      await this.identityResolver.getVerifiedSession()

    if (!verifiedSession) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'NO_SESSION'
      }
    }

    if (
      verifiedSession.deviceId !== device.id ||
      verifiedSession.tenantId !== device.tenantId
    ) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_REVOKED'
      }
    }

    const session = await prisma.userSession.findUnique({
      where: {
        id: verifiedSession.sessionId
      },
      select: {
        userId: true,
        tenantId: true,
        deviceId: true,
        sessionType: true,
        status: true,
        absoluteExpiresAt: true,
        credentialVersion: true,
        mfaSatisfied: true,
        user: {
          select: {
            status: true,
            credential: {
              select: {
                status: true,
                credentialVersion: true
              }
            }
          }
        }
      }
    })

    if (
      !session ||
      session.userId !== verifiedSession.userId ||
      session.tenantId !== device.tenantId ||
      session.deviceId !== device.id ||
      session.sessionType !== 'DESKTOP' ||
      session.status !== 'ACTIVE' ||
      session.user.status !== 'ACTIVE' ||
      session.user.credential?.status !== 'ACTIVE' ||
      session.credentialVersion !==
        session.user.credential.credentialVersion
    ) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_REVOKED'
      }
    }

    const now = new Date()

    if (session.absoluteExpiresAt <= now) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_EXPIRED'
      }
    }

    const tenantSettings = await prisma.tenantSettings.findUnique({
      where: {
        tenantId: device.tenantId
      },
      select: {
        requireMfaForAdministrators: true
      }
    })

    if (
      !tenantSettings ||
      (tenantSettings.requireMfaForAdministrators &&
        !session.mfaSatisfied)
    ) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_LOCKED'
      }
    }

    const membership = await prisma.userMembership.findFirst({
      where: {
        tenantId: device.tenantId,
        userId: session.userId,
        status: 'ACTIVE',
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: now } }
        ],
        roleAssignments: {
          some: {
            status: 'ACTIVE',
            validFrom: {
              lte: now
            },
            OR: [
              { validUntil: null },
              { validUntil: { gt: now } }
            ],
            role: {
              is: {
                status: 'ACTIVE'
              }
            }
          }
        }
      },
      select: {
        id: true
      }
    })

    if (!membership) {
      return {
        ...baseStatus(),
        state: 'LOGIN_REQUIRED',
        reason: 'SESSION_REVOKED'
      }
    }

    return {
      ...baseStatus(),
      state: 'APP_READY',
      reason: null
    }
  }
}