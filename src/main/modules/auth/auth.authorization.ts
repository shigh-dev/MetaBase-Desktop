// src/main/modules/auth/auth.authorization.ts
import {methods as updates,policy as updatePolicy} from '../../../shared/contracts/update/update'

import { net } from 'electron'

import type { RpcAuthorizers } from '../../platform/ipc/rpc-router'

import { RpcFault } from '../../platform/ipc/rpc-router'

import { connectDatabase } from '../../database/client'

import { requireActiveLicense, LicenseFault } from '../license/license.service'

import { WORKSPACE_METHODS } from '../../../shared/contracts/workspace'

import { SETTINGS_METHODS } from '../../../shared/contracts/settings'
import { BACKUP_CONTROL, BACKUP_CONTROL_POLICY } from '../../../shared/contracts/backup/backup-control'
import { BACKUP_LOCAL_RESTORE_METHOD } from '../../../shared/contracts/backup/backup-inspection'
import { PRINTING_METHODS, PRINTING_POLICY } from '../../../shared/contracts/printing/printing'
import { USER_PROFILE_METHODS, USER_PROFILE_POLICY } from '../../../shared/contracts/user-profile/user-profile'

import { CONNECT_METHODS, CONNECT_POLICY } from '../../../shared/contracts/connect/connect.control'
import { authSessionService } from './auth.session'
import { FACTORY_RESET_METHODS, FACTORY_RESET_POLICY } from '../../../shared/contracts/factory-reset'
import { RECOVERY_SETTINGS_METHODS, RECOVERY_SETTINGS_POLICY } from '../../../shared/contracts/password-recovery'

import { AuthFault } from './auth.security'

import type { AuthenticatedContext } from './auth.session'

import {
  ensureFeatureOwnerPermissions,
  isFeaturePermissionPolicyCompatible,
  isFeatureModuleLicensed
} from '../../platform/authorization/feature.authorization'

export type AuthorizationTarget =
  | {
      scope: 'TENANT'
      tenantId: string
    }
  | {
      scope: 'LEGAL_ENTITY'
      tenantId: string
      legalEntityId: string
    }
  | {
      scope: 'BRANCH'
      tenantId: string
      legalEntityId: string
      branchId: string
    }

const PERMISSION_CODE = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const SCOPE_LEVEL = {
  BRANCH: 1,
  LEGAL_ENTITY: 2,
  TENANT: 3,
  ANY: 3
} as const

function deny(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function isOperationallyOnline(): boolean {
  try {
    return net.isOnline()
  } catch {
    return false
  }
}

function validateTarget(target: AuthorizationTarget): void {
  if (!target || typeof target !== 'object' || !UUID.test(target.tenantId)) {
    deny()
  }

  switch (target.scope) {
    case 'TENANT':
      if (Object.keys(target).length !== 2) {
        deny()
      }
      return

    case 'LEGAL_ENTITY':
      if (Object.keys(target).length !== 3 || !UUID.test(target.legalEntityId)) {
        deny()
      }
      return

    case 'BRANCH':
      if (
        Object.keys(target).length !== 4 ||
        !UUID.test(target.legalEntityId) ||
        !UUID.test(target.branchId)
      ) {
        deny()
      }
      return

    default:
      deny()
  }
}

function targetAssignments(target: AuthorizationTarget): Array<Record<string, unknown>> {
  const scopes: Array<Record<string, unknown>> = [
    {
      scope: 'TENANT',
      targetKey: `TENANT:${target.tenantId}`,
      legalEntityId: null,
      branchId: null
    }
  ]

  if (target.scope !== 'TENANT') {
    scopes.push({
      scope: 'LEGAL_ENTITY',
      targetKey: `LEGAL_ENTITY:${target.legalEntityId}`,
      legalEntityId: target.legalEntityId,
      branchId: null
    })
  }

  if (target.scope === 'BRANCH') {
    scopes.push({
      scope: 'BRANCH',
      targetKey: `BRANCH:${target.branchId}`,
      legalEntityId: target.legalEntityId,
      branchId: target.branchId
    })
  }

  return scopes
}

async function validateResource(target: AuthorizationTarget): Promise<void> {
  const prisma = await connectDatabase()

  const tenant = await prisma.tenant.findUnique({
    where: {
      id: target.tenantId
    },
    select: {
      status: true,
      archivedAt: true
    }
  })

  if (!tenant || tenant.status !== 'ACTIVE' || tenant.archivedAt !== null) {
    deny()
  }

  if (target.scope === 'TENANT') {
    return
  }

  const entity = await prisma.legalEntity.findFirst({
    where: {
      id: target.legalEntityId,
      tenantId: target.tenantId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!entity) {
    deny()
  }

  if (target.scope === 'LEGAL_ENTITY') {
    return
  }

  const branch = await prisma.branch.findFirst({
    where: {
      id: target.branchId,
      tenantId: target.tenantId,
      legalEntityId: target.legalEntityId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!branch) {
    deny()
  }
}

export async function authorizeWorkspaceContext(context: AuthenticatedContext): Promise<void> {
  const license = await requireActiveLicense()

  if (license.tenantId !== context.tenantId) {
    deny()
  }

  await validateResource({
    scope: 'TENANT',
    tenantId: context.tenantId
  })

  const prisma = await connectDatabase()

  const settings = await prisma.tenantSettings.findUnique({
    where: {
      tenantId: context.tenantId
    },
    select: {
      requireMfaForAdministrators: true
    }
  })

  if (!settings || (settings.requireMfaForAdministrators && !context.mfaSatisfied)) {
    deny()
  }
}

async function authorizePermission(
  context: AuthenticatedContext,
  permissionCode: string,
  target: AuthorizationTarget
): Promise<void> {
  if (
    !PERMISSION_CODE.test(permissionCode) ||
    permissionCode.length > 96 ||
    target.tenantId !== context.tenantId
  ) {
    deny()
  }

  validateTarget(target)

  const claims = await requireActiveLicense()

  if (claims.tenantId !== context.tenantId) {
    deny()
  }

  await validateResource(target)

  const prisma = await connectDatabase()
  const now = new Date()

  const settings = await prisma.tenantSettings.findUnique({
    where: {
      tenantId: context.tenantId
    },
    select: {
      requireMfaForAdministrators: true
    }
  })

  if (!settings || (settings.requireMfaForAdministrators && !context.mfaSatisfied)) {
    deny()
  }

  const permission = await prisma.permission.findUnique({
    where: {
      code: permissionCode
    },
    select: {
      id: true,
      module: true,
      resource: true,
      action: true,
      riskLevel: true,
      isSystemManaged: true,
      status: true,
      allowedScope: true,
      canUseOffline: true,
      requiresFreshAuthentication: true,
      requiresOnlineApproval: true,
      deprecatedAt: true,
      disabledAt: true
    }
  })

  if (
    !permission ||
    !isFeaturePermissionPolicyCompatible(permissionCode, permission) ||
    permission.status !== 'ACTIVE' ||
    permission.deprecatedAt !== null ||
    permission.disabledAt !== null ||
    (!permission.canUseOffline && !isOperationallyOnline()) ||
    permission.requiresOnlineApproval ||
    permission.requiresFreshAuthentication
  ) {
    deny()
  }

  const allowedLevel = SCOPE_LEVEL[permission.allowedScope]

  const requestedLevel = SCOPE_LEVEL[target.scope]

  if (allowedLevel === undefined || allowedLevel < requestedLevel) {
    deny()
  }

  if (!isFeatureModuleLicensed(permission.module, permissionCode, claims.features)) {
    deny()
  }

  const rolePermission = await prisma.rolePermission.findFirst({
    where: {
      roleOwnerKey: context.tenantId,
      permissionId: permission.id,
      status: 'ACTIVE',
      revokedAt: null,
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
      role: { is: {
        tenantId: context.tenantId,
        ownerKey: context.tenantId,
        kind: 'TENANT',
        status: 'ACTIVE',
        archivedAt: null,
        roleAssignments: { some: {
          tenantId: context.tenantId,
          membershipId: context.membershipId,
          status: 'ACTIVE',
          revokedAt: null,
          validFrom: { lte: now },
          OR: [{ validUntil: null }, { validUntil: { gt: now } }],
          AND: [{ OR: targetAssignments(target) }]
        } }
      } }
    },
    select: { id: true }
  })

  if (!rolePermission) {
    deny()
  }
}

export async function requireScopedPermission(
  senderId: number,
  permissionCode: string,
  target: AuthorizationTarget
): Promise<AuthenticatedContext> {
  if (!Number.isSafeInteger(senderId) || senderId <= 0) {
    deny()
  }

  const context = await authSessionService.requireAuthenticated(senderId)

  await authorizePermission(context, permissionCode, target)

  const current = await authSessionService.requireAuthenticated(senderId)

  if (
    current.sessionId !== context.sessionId ||
    current.userId !== context.userId ||
    current.tenantId !== context.tenantId ||
    current.deviceId !== context.deviceId ||
    current.membershipId !== context.membershipId
  ) {
    deny()
  }

  return current
}

export async function withScopedReadPermissions<T>(
  senderId: number,
  work: (actor: AuthenticatedContext, check: (code: string, target: AuthorizationTarget) => Promise<void>) => Promise<T>
): Promise<T> {
  if (!Number.isSafeInteger(senderId) || senderId <= 0) deny()
  const actor = await authSessionService.requireAuthenticated(senderId)
  let open = true
  try {
    const result = await work(actor, async (code, target) => {
      if (!open) deny()
      await authorizePermission(actor, code, target)
    })
    const current = await authSessionService.requireAuthenticated(senderId)
    if (current.sessionId !== actor.sessionId || current.userId !== actor.userId ||
      current.tenantId !== actor.tenantId || current.deviceId !== actor.deviceId ||
      current.membershipId !== actor.membershipId || current.credentialVersion !== actor.credentialVersion ||
      current.mfaSatisfied !== actor.mfaSatisfied || current.mustChangePassword !== actor.mustChangePassword) deny()
    return result
  } finally { open = false }
}

function isSelfServiceOperation(method: string, policy: string): boolean {
  if (policy === FACTORY_RESET_POLICY) return Object.values(FACTORY_RESET_METHODS).some(value => value === method)
  if (policy === RECOVERY_SETTINGS_POLICY) return RECOVERY_SETTINGS_METHODS.some(value => value === method)
  if(policy===updatePolicy)return Object.values(updates).some(value=>value===method)
  if (policy === CONNECT_POLICY) return Object.values(CONNECT_METHODS).some(value => value === method)
  if (policy === BACKUP_CONTROL_POLICY) return method === BACKUP_LOCAL_RESTORE_METHOD || Object.values(BACKUP_CONTROL).some(value => value === method)
  if (policy === PRINTING_POLICY) return Object.values(PRINTING_METHODS).some(value => value === method)
  if (policy === USER_PROFILE_POLICY) return Object.values(USER_PROFILE_METHODS).some(value => value === method)
  if (policy !== 'settings.self') {
    return false
  }

  return method === SETTINGS_METHODS.SNAPSHOT || method === SETTINGS_METHODS.UPDATE_PREFERENCES
}

let catalogBootstrapCompleted = false

let catalogBootstrapInFlight: Promise<void> | null = null

async function ensureCatalogOwnerPermissions(): Promise<void> {
  if (catalogBootstrapCompleted) {
    return
  }

  if (catalogBootstrapInFlight === null) {
    catalogBootstrapInFlight = (async (): Promise<void> => {
      const { bootstrapCatalogOwnerPermissions } =
        await import('../catalog/catalog.permissions.bootstrap')

      const completed = await bootstrapCatalogOwnerPermissions()

      if (!completed) {
        throw new Error('CATALOG_OWNER_PROVISIONING_UNAVAILABLE')
      }

      catalogBootstrapCompleted = true
    })()
  }

  const pending = catalogBootstrapInFlight

  try {
    await pending
  } finally {
    if (catalogBootstrapInFlight === pending) {
      catalogBootstrapInFlight = null
    }
  }
}

const authorizers: RpcAuthorizers = {
  verifySession: async (event, method, policy) => {
    try {
      const passive = (policy===updatePolicy && (method===updates.status||method===updates.check)) || policy === CONNECT_POLICY && method === CONNECT_METHODS.STATUS
      const authenticate = () => passive ? authSessionService.requireAuthenticatedPassive(event.sender.id) : authSessionService.requireAuthenticated(event.sender.id)
      const context = await authenticate()

      if (method === WORKSPACE_METHODS.CONTEXT && policy === WORKSPACE_METHODS.CONTEXT) {
        await authorizeWorkspaceContext(context)

        await ensureCatalogOwnerPermissions()

        await ensureFeatureOwnerPermissions(context.tenantId)
      } else if (isSelfServiceOperation(method, policy)) {
        await authorizeWorkspaceContext(context)
      } else {
        await ensureFeatureOwnerPermissions(context.tenantId, policy)

        await authorizePermission(context, policy, {
          scope: 'TENANT',
          tenantId: context.tenantId
        })
      }

      const current = await authenticate()

      if (
        current.sessionId !== context.sessionId ||
        current.userId !== context.userId ||
        current.tenantId !== context.tenantId ||
        current.deviceId !== context.deviceId ||
        current.membershipId !== context.membershipId
      ) {
        return null
      }

      return {
        kind: 'session',
        userId: current.userId,
        tenantId: current.tenantId,
        deviceId: current.deviceId,
        sessionId: current.sessionId
      }
    } catch (error: unknown) {
      // Only Connect receives more specific error codes; its authorization rules stay unchanged.
      if(policy===CONNECT_POLICY){
        if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')throw new RpcFault('CONNECT_WORKSPACE_DENIED')
        if(error instanceof LicenseFault)throw new RpcFault('CONNECT_WORKSPACE_DENIED')
        if(error instanceof AuthFault&&['AUTH_REQUIRED','INVALID_CREDENTIALS','SESSION_LOCKED','PASSWORD_CHANGE_REQUIRED','ACCESS_DENIED'].includes(error.code))throw new RpcFault('CONNECT_SESSION_INVALID')
      }
      if (error instanceof RpcFault) {
        throw error
      }

      if (error instanceof AuthFault) {
        switch (error.code) {
          case 'AUTH_REQUIRED':
          case 'INVALID_CREDENTIALS':
            return null

          case 'RATE_LIMITED':
          case 'ACCOUNT_LOCKED':
            throw new RpcFault('RATE_LIMITED')

          case 'SESSION_LOCKED':
          case 'PASSWORD_CHANGE_REQUIRED':
          case 'ACCESS_DENIED':
            throw new RpcFault('ACCESS_DENIED')

          case 'UNAVAILABLE':
            throw new RpcFault('UNAVAILABLE')
        }
      }

      if (error instanceof LicenseFault) {
        throw new RpcFault('ACCESS_DENIED')
      }
      throw error
    }
  }
}

export default authorizers
