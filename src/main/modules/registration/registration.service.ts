// src/main/modules/registration/registration.service.ts

import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'

import type {
  RegistrationAvailability,
  RegistrationRequest,
  RegistrationResult
} from '../../../shared/contracts/registration'

import {
  isRegistrationRequest
} from '../../../shared/contracts/registration'

import {
  RegistrationFailure,
  enforceRegistrationRateLimit,
  ensureInstallationIdentity,
  hashAdministratorPassword,
  isRegistrationSealed,
  sealRegistration
} from './registration.security'

import {
  grantCatalogOwnerPermissions
} from '../catalog/catalog.permissions.bootstrap'

type Db = Prisma.TransactionClient

const OWNER_PERMISSIONS = [
  ['organization.manage', 'organization', 'manage', 'HIGH'],
  ['branches.manage', 'branches', 'manage', 'HIGH'],
  ['users.manage', 'users', 'manage', 'CRITICAL'],
  ['roles.manage', 'roles', 'manage', 'CRITICAL'],
  ['settings.manage', 'settings', 'manage', 'HIGH'],
  ['inventory.manage', 'inventory', 'manage', 'HIGH'],
  ['sales.manage', 'sales', 'manage', 'HIGH'],
  ['reports.view', 'reports', 'view', 'LOW'],
  ['license.view', 'license', 'view', 'LOW']
] as const

function eventHash(
  value: Record<string, unknown>
): string {
  return createHash('sha256')
    .update(JSON.stringify(value), 'utf8')
    .digest('hex')
}

async function isEmptyInstallation(
  db: Db
): Promise<boolean> {
  if (await db.tenant.count() !== 0) return false
  if (await db.legalEntity.count() !== 0) return false
  if (await db.branch.count() !== 0) return false
  if (await db.user.count() !== 0) return false
  if (await db.userCredential.count() !== 0) return false
  if (await db.userMembership.count() !== 0) return false
  if (await db.device.count() !== 0) return false
  if (await db.auditEvent.count() !== 0) return false

  if (
    await db.role.count({
      where: { kind: 'TENANT' }
    }) !== 0
  ) {
    return false
  }

  if (
    await db.securityEvent.count({
      where: {
        tenantId: { not: null }
      }
    }) !== 0
  ) {
    return false
  }

  return true
}

export class RegistrationService {
  private registering = false

  async getStatus(): Promise<RegistrationAvailability> {
    try {
      if (await isRegistrationSealed()) {
        return { state: 'CLOSED' }
      }

      const db = await connectDatabase()

      return (await isEmptyInstallation(db))
        ? { state: 'OPEN' }
        : { state: 'CLOSED' }
    } catch {
      return { state: 'BLOCKED' }
    }
  }

  async register(
    payload: RegistrationRequest
  ): Promise<RegistrationResult> {
    if (this.registering) {
      throw new RegistrationFailure('BUSY')
    }

    this.registering = true

    try {
      enforceRegistrationRateLimit()

      if (!isRegistrationRequest(payload)) {
        throw new RegistrationFailure('BLOCKED')
      }

      if (await isRegistrationSealed()) {
        throw new RegistrationFailure('CLOSED')
      }

      const prisma = await connectDatabase()

      if (!(await isEmptyInstallation(prisma))) {
        throw new RegistrationFailure('CLOSED')
      }

      const identity = await ensureInstallationIdentity()

      const passwordHash =
        await hashAdministratorPassword(
          payload.administrator.password,
          payload.administrator.username
        )

      const now = new Date()

      const result = await prisma.$transaction(
        async (tx): Promise<RegistrationResult> => {
          if (!(await isEmptyInstallation(tx))) {
            throw new RegistrationFailure('CLOSED')
          }

          const currency = await tx.currency.findUnique({
            where: { code: 'AFN' }
          })

          if (
            currency &&
            currency.status !== 'ACTIVE'
          ) {
            throw new RegistrationFailure('BLOCKED')
          }

          if (!currency) {
            await tx.currency.create({
              data: {
                code: 'AFN',
                name: 'Afghan Afghani',
                nativeName: 'افغانی',
                symbol: '؋',
                minorUnits: 2,
                status: 'ACTIVE',
                isIso4217: true,
                isCustom: false
              }
            })
          }

          const administrator = await tx.user.create({
            data: {
              username:
                payload.administrator.username,
              usernameNormalized:
                payload.administrator.username,
              status: 'ACTIVE',
              activatedAt: now
            }
          })

          await tx.userCredential.create({
            data: {
              userId: administrator.id,
              passwordHash,
              hashAlgorithm: 'ARGON2ID',
              hashParameters: {
                memoryCostKiB: 65_536,
                timeCost: 3,
                parallelism: 1,
                hashLength: 32
              },
              status: 'ACTIVE',
              credentialVersion: 1,
              passwordSetAt: now
            }
          })

          const tenant = await tx.tenant.create({
            data: {
              code: payload.organization.code,
              name: payload.organization.name,
              status: 'ACTIVE',
              createdById: administrator.id,
              updatedById: administrator.id
            }
          })

          const legalEntity =
            await tx.legalEntity.create({
              data: {
                tenantId: tenant.id,
                code: payload.organization.code,
                name: payload.organization.name,
                legalName:
                  payload.organization.legalName ??
                  payload.organization.name,
                countryCode: 'AF',
                status: 'ACTIVE',
                createdById: administrator.id,
                updatedById: administrator.id
              }
            })

          const branch = await tx.branch.create({
            data: {
              tenantId: tenant.id,
              legalEntityId: legalEntity.id,
              code: payload.branch.code,
              name: payload.branch.name,
              branchType: 'MIXED',
              timeZone: 'Asia/Kabul',
              status: 'ACTIVE',
              openedAt: now,
              createdById: administrator.id,
              updatedById: administrator.id
            }
          })

          const membership =
            await tx.userMembership.create({
              data: {
                tenantId: tenant.id,
                userId: administrator.id,
                status: 'ACTIVE',
                approvedById: administrator.id,
                createdById: administrator.id,
                approvedAt: now,
                activatedAt: now
              }
            })

          const ownerRole = await tx.role.create({
            data: {
              tenantId: tenant.id,
              ownerKey: tenant.id,
              code: 'OWNER',
              name: 'Owner',
              kind: 'TENANT',
              status: 'ACTIVE',
              isSystemProtected: true,
              isAssignable: false,
              isDefault: false,
              activatedAt: now
            }
          })

          for (const [
            code,
            module,
            action,
            riskLevel
          ] of OWNER_PERMISSIONS) {
            let permission =
              await tx.permission.findUnique({
                where: { code }
              })

            if (permission) {
              if (
                permission.module !== module ||
                permission.resource !== module ||
                permission.action !== action ||
                permission.status !== 'ACTIVE' ||
                !permission.canUseOffline
              ) {
                throw new RegistrationFailure('BLOCKED')
              }
            } else {
              permission = await tx.permission.create({
                data: {
                  code,
                  module,
                  resource: module,
                  action,
                  status: 'ACTIVE',
                  riskLevel,
                  allowedScope: 'TENANT',
                  isSystemManaged: true,
                  canUseOffline: true,
                  requiresFreshAuthentication:
                    riskLevel === 'CRITICAL',
                  requiresOnlineApproval: false
                }
              })
            }

            await tx.rolePermission.create({
              data: {
                roleOwnerKey: tenant.id,
                roleId: ownerRole.id,
                permissionId: permission.id,
                status: 'ACTIVE'
              }
            })
          }

          await grantCatalogOwnerPermissions(
            tx,
            tenant.id,
            ownerRole.id
          )

          await tx.roleAssignment.create({
            data: {
              tenantId: tenant.id,
              membershipId: membership.id,
              roleId: ownerRole.id,
              scope: 'TENANT',
              targetKey: `TENANT:${tenant.id}`,
              status: 'ACTIVE',
              grantedById: administrator.id,
              validFrom: now
            }
          })

          await tx.tenantSettings.create({
            data: {
              tenantId: tenant.id,
              defaultCurrencyCode: 'AFN',
              defaultLocale: 'fa-AF',
              defaultTimeZone: 'Asia/Kabul',
              defaultCountryCode: 'AF',
              supportedLocales: ['fa', 'ps', 'en'],
              requireDeviceApproval: true,
              allowOfflineOperation: true,
              allowExternalConnections: false
            }
          })

          await tx.legalEntitySettings.create({
            data: {
              tenantId: tenant.id,
              legalEntityId: legalEntity.id,
              functionalCurrencyCode: 'AFN',
              defaultCurrencyCode: 'AFN',
              defaultLocale: 'fa-AF',
              defaultTimeZone: 'Asia/Kabul'
            }
          })

          await tx.branchSettings.create({
            data: {
              tenantId: tenant.id,
              legalEntityId: legalEntity.id,
              branchId: branch.id,
              defaultCurrencyCode: 'AFN',
              defaultLocale: 'fa-AF',
              defaultTimeZone: 'Asia/Kabul'
            }
          })

          const device = await tx.device.create({
            data: {
              id: identity.deviceId,
              tenantId: tenant.id,
              legalEntityId: legalEntity.id,
              branchId: branch.id,
              assignedUserId: administrator.id,
              deviceCode: 'PRIMARY',
              displayName: payload.device.displayName,
              kind: 'DESKTOP_WORKSTATION',
              status: 'ACTIVE',
              trustStatus: 'VERIFIED',
              installationIdHash:
                identity.installationIdHash,
              publicKeyFingerprint:
                identity.publicKeyFingerprint,
              activeCredentialVersion: 1,
              isManaged: true,
              isHub: true,
              requiresReauthentication: false,
              enrolledAt: now,
              approvedAt: now,
              activatedAt: now,
              lastTrustVerifiedAt: now
            }
          })

          await tx.deviceCredential.create({
            data: {
              tenantId: tenant.id,
              deviceId: device.id,
              credentialVersion: 1,
              purpose: 'AUTHENTICATION',
              status: 'ACTIVE',
              keyAlgorithm: 'ED25519',
              publicKey: identity.publicKeyPem,
              publicKeyFingerprint:
                identity.publicKeyFingerprint,
              proofOfPossessionVerifiedAt: now,
              validFrom: now,
              activatedAt: now
            }
          })

          await tx.tenant.update({
            where: { id: tenant.id },
            data: {
              originDeviceId: device.id
            }
          })

          await tx.legalEntity.update({
            where: { id: legalEntity.id },
            data: {
              originDeviceId: device.id
            }
          })

          await tx.branch.update({
            where: { id: branch.id },
            data: {
              originDeviceId: device.id
            }
          })

          const originNodeKey = `DEVICE:${device.id}`

          const auditEvent = {
            eventId: randomUUID(),
            tenantId: tenant.id,
            legalEntityId: legalEntity.id,
            branchId: branch.id,
            actorUserId: administrator.id,
            actorMembershipId: membership.id,
            actorDeviceId: device.id,
            actorKind: 'USER' as const,
            category: 'SYSTEM_OPERATION' as const,
            outcome: 'SUCCESS' as const,
            origin: 'DESKTOP' as const,
            actionCode: 'REGISTRATION_COMPLETED',
            resourceType: 'Tenant',
            resourceId: tenant.id,
            isSecurityRelevant: true,
            originNodeKey,
            chainKey: `TENANT:${tenant.id}:AUDIT`,
            occurredAt: now
          }

          await tx.auditEvent.create({
            data: {
              ...auditEvent,
              chainSequence: 1n,
              previousEventHash: null,
              eventHash: eventHash({
                ...auditEvent,
                occurredAt: now.toISOString(),
                chainSequence: '1',
                previousEventHash: null
              })
            }
          })

          const securityEvent = {
            eventId: randomUUID(),
            tenantId: tenant.id,
            legalEntityId: legalEntity.id,
            branchId: branch.id,
            ownerScopeKey: `TENANT:${tenant.id}`,
            actorUserId: administrator.id,
            actorMembershipId: membership.id,
            actorDeviceId: device.id,
            subjectDeviceId: device.id,
            actorKind: 'USER' as const,
            category: 'DEVICE_ENROLLMENT' as const,
            outcome: 'SUCCESS' as const,
            severity: 'INFO' as const,
            detectionMethod: 'APPLICATION' as const,
            actionCode: 'INITIAL_DEVICE_ENROLLED',
            originNodeKey,
            chainKey: `TENANT:${tenant.id}:SECURITY`,
            occurredAt: now
          }

          await tx.securityEvent.create({
            data: {
              ...securityEvent,
              chainSequence: 1n,
              previousEventHash: null,
              eventHash: eventHash({
                ...securityEvent,
                occurredAt: now.toISOString(),
                chainSequence: '1',
                previousEventHash: null
              })
            }
          })

          return {
            state: 'LICENSE_REQUIRED',
            tenantId: tenant.id,
            legalEntityId: legalEntity.id,
            branchId: branch.id,
            administratorUserId: administrator.id,
            deviceId: device.id,
            installationIdHash:
              identity.installationIdHash,
            devicePublicKeyFingerprint:
              identity.publicKeyFingerprint
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 15_000
        }
      )

      await sealRegistration(
        result.tenantId,
        result.deviceId
      )

      return result
    } catch (error: unknown) {
      if (error instanceof RegistrationFailure) {
        throw error
      }

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error
      ) {
        if (error.code === 'P2034') {
          throw new RegistrationFailure('BUSY')
        }

        if (error.code === 'P2002') {
          throw new RegistrationFailure('CLOSED')
        }
      }

      console.error(
        '[MetaBase] Registration failed:',
        {
          errorName:
            error instanceof Error
              ? error.name
              : 'Unknown'
        }
      )

      throw new RegistrationFailure('UNAVAILABLE')
    } finally {
      this.registering = false
    }
  }
}