// src/main/modules/catalog/catalog.permissions.bootstrap.ts

import {
  Prisma
} from '../../../../generated/prisma/client'

import {
  connectDatabase
} from '../../database/client'

import {
  requireActiveLicense
} from '../license/license.service'

import {
  getFeaturePermissions
} from '../../platform/permissions/feature-permissions.registry'

import {
  expectedPolicy, upgradeReviewedOfflinePermission
} from '../../platform/permissions/feature-permission-policy'

type Transaction = Prisma.TransactionClient

function integrityError(stage: string, code?: string, fields?: string[]): never {
  console.error('[MetaBase] Owner permission integrity mismatch', {
    stage, code, fields
  })
  throw new Error('FEATURE_PERMISSION_INTEGRITY_ERROR')
}

export async function grantFeatureOwnerPermissions(
  tx: Transaction,
  tenantId: string,
  ownerRoleId: string
): Promise<void> {
  const owner = await tx.role.findFirst({
    where: {
      id: ownerRoleId,
      tenantId,
      ownerKey: tenantId,
      code: 'OWNER',
      kind: 'TENANT',
      status: 'ACTIVE',
      isSystemProtected: true,
      isAssignable: false,
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!owner) {
    integrityError('owner-role')
  }

  for (const definition of getFeaturePermissions()) {
    let permission = await tx.permission.findUnique({
      where: {
        code: definition.code
      }
    })

    if (!permission) {
      permission = await tx.permission.create({
        data: {
          code: definition.code,
          module: definition.module,
          resource: definition.resource,
          action: definition.action,
          status: 'ACTIVE',
          riskLevel: definition.riskLevel,
          allowedScope: definition.allowedScope,
          isSystemManaged: true,
          canUseOffline: definition.canUseOffline,
          requiresFreshAuthentication:
            definition.requiresFreshAuthentication,
          requiresOnlineApproval:
            definition.requiresOnlineApproval
        }
      })
    } else {
      // workspace.context reaches this bootstrap BEFORE feature provisioning.
      // Apply the same narrowly reviewed migration here, inside this transaction,
      // then keep the original strict integrity checks.
      permission = await upgradeReviewedOfflinePermission(tx, permission, definition.featureId, definition.code, expectedPolicy(definition))
    }

    const expected = {
      ...expectedPolicy(definition),
      code: definition.code,
      status: 'ACTIVE',
      deprecatedAt: null,
      disabledAt: null
    } as const
    const stored = permission
    const fields = (Object.keys(expected) as (keyof typeof expected)[])
      .filter(key => stored[key] !== expected[key])
    if (fields.length) {
      integrityError('permission-policy', definition.code, fields)
    }

    const existing = await tx.rolePermission.findUnique({
      where: {
        roleOwnerKey_roleId_permissionId: {
          roleOwnerKey: tenantId,
          roleId: ownerRoleId,
          permissionId: permission.id
        }
      }
    })

    if (existing) {
      if (
        existing.status !== 'ACTIVE' ||
        existing.revokedAt !== null ||
        existing.suspendedAt !== null ||
        existing.validUntil !== null
      ) {
        integrityError('owner-grant', definition.code)
      }

      continue
    }

    await tx.rolePermission.create({
      data: {
        roleOwnerKey: tenantId,
        roleId: ownerRoleId,
        permissionId: permission.id,
        status: 'ACTIVE'
      }
    })
  }
}

export async function grantCatalogOwnerPermissions(
  tx: Transaction,
  tenantId: string,
  ownerRoleId: string
): Promise<void> {
  await grantFeatureOwnerPermissions(
    tx,
    tenantId,
    ownerRoleId
  )
}

export async function bootstrapCatalogOwnerPermissions():
  Promise<boolean> {
  const claims = await requireActiveLicense()
  const prisma = await connectDatabase()
  const now = new Date()

  return prisma.$transaction(
    async (tx): Promise<boolean> => {
      const tenant = await tx.tenant.findUnique({
        where: {
          id: claims.tenantId
        },
        select: {
          id: true,
          status: true,
          archivedAt: true
        }
      })

      if (
        !tenant ||
        tenant.status !== 'ACTIVE' ||
        tenant.archivedAt !== null
      ) {
        return false
      }

      const owner = await tx.role.findFirst({
        where: {
          tenantId: tenant.id,
          ownerKey: tenant.id,
          code: 'OWNER',
          kind: 'TENANT',
          status: 'ACTIVE',
          archivedAt: null,
          isSystemProtected: true,
          isAssignable: false
        },
        select: {
          id: true
        }
      })

      if (!owner) {
        return false
      }

      const assignment = await tx.roleAssignment.findFirst({
        where: {
          tenantId: tenant.id,
          roleId: owner.id,
          scope: 'TENANT',
          targetKey: `TENANT:${tenant.id}`,
          status: 'ACTIVE',
          revokedAt: null,
          validFrom: {
            lte: now
          },
          OR: [
            {
              validUntil: null
            },
            {
              validUntil: {
                gt: now
              }
            }
          ],
          membership: {
            status: 'ACTIVE',
            archivedAt: null,
            OR: [
              {
                expiresAt: null
              },
              {
                expiresAt: {
                  gt: now
                }
              }
            ]
          }
        },
        select: {
          id: true
        }
      })

      if (!assignment) {
        return false
      }

      await grantFeatureOwnerPermissions(
        tx,
        tenant.id,
        owner.id
      )

      return true
    },
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5_000,
      timeout: 15_000
    }
  )
}