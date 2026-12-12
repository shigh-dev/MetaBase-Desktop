// src\main\platform\authorization\feature.authorization.ts

import { Prisma } from '../../../../generated/prisma/client'
import { LICENSE_FULL_SUITE_FEATURE } from '../../../shared/contracts/license'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../ipc/rpc-router'
import type { RpcContext } from '../ipc/rpc-router'
import { requireActiveLicense } from '../../modules/license/license.service'
import { authSessionService } from '../../modules/auth/auth.session'
import type { AuthorizationTarget } from '../../modules/auth/auth.authorization'

type PermissionRisk = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
type PermissionScope = 'TENANT' | 'LEGAL_ENTITY' | 'BRANCH' | 'ANY'

interface DeclaredPermission {
  readonly code: string
  readonly module: string
  readonly resource: string
  readonly action: string
  readonly riskLevel: PermissionRisk
  readonly allowedScope?: PermissionScope
  readonly canUseOffline?: boolean
  readonly requiresFreshAuthentication?: boolean
  readonly requiresOnlineApproval?: boolean
}

interface PermissionManifest {
  readonly id: string
  readonly definitions: readonly DeclaredPermission[]
  readonly licenseFeature?: string
}

type DiscoveredModule = { readonly default?: PermissionManifest }
type PermissionEntry = {
  readonly manifestId: string
  readonly licenseFeature: string
  readonly definition: DeclaredPermission
}

const CODE = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/
const TOKEN = /^[a-z][a-z0-9-]*$/
const RISKS = new Set<PermissionRisk>([
  'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
])
const SCOPES = new Set<PermissionScope>([
  'TENANT', 'LEGAL_ENTITY', 'BRANCH', 'ANY'
])
const LEGACY_CORE_MODULES = new Set([
  'organization', 'branches', 'users', 'roles',
  'settings', 'license', 'catalog'
])
const LEGACY_MANIFESTS = new Set(['catalog', 'products'])

const discovered = import.meta.glob<DiscoveredModule>(
  '../../modules/*/*.permissions.ts',
  { eager: true }
)

const permissionEntries = new Map<string, PermissionEntry>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

for (const [path, module] of Object.entries(discovered).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  const manifest = module.default
  if (manifest === undefined) continue

  if (
    !isRecord(manifest) ||
    typeof manifest.id !== 'string' ||
    !TOKEN.test(manifest.id) ||
    !Array.isArray(manifest.definitions) ||
    path !== `../../modules/${manifest.id}/${manifest.id}.permissions.ts`
  ) {
    throw new Error(`INVALID_FEATURE_PERMISSION_MANIFEST:${path}`)
  }

  const id = manifest.id
  const entitlement = manifest.licenseFeature === undefined
    ? null
    : manifest.licenseFeature

  if (
    entitlement !== null &&
    (typeof entitlement !== 'string' || !TOKEN.test(entitlement) ||
      entitlement === LICENSE_FULL_SUITE_FEATURE)
  ) {
    throw new Error(`INVALID_FEATURE_LICENSE_MAPPING:${id}`)
  }

  for (const entry of manifest.definitions as unknown[]) {
    if (
      !isRecord(entry) ||
      typeof entry.code !== 'string' ||
      !CODE.test(entry.code) ||
      entry.code.length > 96 ||
      typeof entry.module !== 'string' ||
      !TOKEN.test(entry.module) ||
      entry.module === LICENSE_FULL_SUITE_FEATURE ||
      typeof entry.resource !== 'string' ||
      !TOKEN.test(entry.resource) ||
      typeof entry.action !== 'string' ||
      !TOKEN.test(entry.action) ||
      !RISKS.has(entry.riskLevel as PermissionRisk) ||
      (entry.allowedScope !== undefined &&
        !SCOPES.has(entry.allowedScope as PermissionScope)) ||
      (entry.canUseOffline !== undefined &&
        typeof entry.canUseOffline !== 'boolean') ||
      (entry.requiresFreshAuthentication !== undefined &&
        typeof entry.requiresFreshAuthentication !== 'boolean') ||
      (entry.requiresOnlineApproval !== undefined &&
        typeof entry.requiresOnlineApproval !== 'boolean')
    ) {
      throw new Error(`INVALID_FEATURE_PERMISSION_DEFINITION:${id}`)
    }

    if (permissionEntries.has(entry.code)) {
      throw new Error(`DUPLICATE_FEATURE_PERMISSION:${entry.code}`)
    }

    permissionEntries.set(entry.code, {
      manifestId: id,
      licenseFeature: (entitlement as string | null) ?? entry.module,
      definition: entry as unknown as DeclaredPermission
    })
  }
}

export type FeatureScope =
  | { readonly scope: 'TENANT' }
  | { readonly scope: 'LEGAL_ENTITY'; readonly legalEntityId: string }
  | {
      readonly scope: 'BRANCH'
      readonly legalEntityId: string
      readonly branchId: string
    }

export interface AuthorizedFeatureActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

function deny(): never {
  throw new RpcFault('ACCESS_DENIED')
}

const registeredLicenseEntitlements = new Set(
  [...permissionEntries.values()].map((entry) => entry.licenseFeature)
)

export function isLicenseFeatureEntitled(
  entitlement: string,
  licensedFeatures: readonly string[]
): boolean {
  if (licensedFeatures.includes(entitlement)) return true

  return (
    registeredLicenseEntitlements.has(entitlement) &&
    licensedFeatures.includes(LICENSE_FULL_SUITE_FEATURE)
  )
}

export function isFeatureModuleLicensed(
  permissionModule: string,
  permissionCode: string,
  licensedFeatures: readonly string[]
): boolean {
  const declared = permissionEntries.get(permissionCode)

  if (declared && declared.definition.module !== permissionModule) {
    return false
  }

  if (LEGACY_CORE_MODULES.has(permissionModule)) return true

  if (!declared) {
    return permissionModule !== LICENSE_FULL_SUITE_FEATURE &&
      licensedFeatures.includes(permissionModule)
  }

  return isLicenseFeatureEntitled(declared.licenseFeature, licensedFeatures)
}

const pendingByTenant = new Map<string, Promise<void>>()
const provisionedByTenant = new Map<string, Set<string>>()

async function serialized(
  tenantId: string,
  work: () => Promise<void>
): Promise<void> {
  const previous = pendingByTenant.get(tenantId) ?? Promise.resolve()
  const current = previous.catch(() => undefined).then(work)
  pendingByTenant.set(tenantId, current)
  try {
    await current
  } finally {
    if (pendingByTenant.get(tenantId) === current) {
      pendingByTenant.delete(tenantId)
    }
  }
}

async function provision(
  tenantId: string,
  requestedCode?: string
): Promise<void> {
  const alreadyProvisioned = provisionedByTenant.get(tenantId)
  const requested = requestedCode === undefined ? undefined : permissionEntries.get(requestedCode)
  const entries: Iterable<[string, PermissionEntry]> = requestedCode === undefined
    ? permissionEntries.entries()
    : requested ? [[requestedCode, requested]] : []
  const selected = [...entries].filter(([code, entry]) =>
    !LEGACY_MANIFESTS.has(entry.manifestId) && !alreadyProvisioned?.has(code)
  )

  if (selected.length === 0) return
  const claims = await requireActiveLicense()
  if (claims.tenantId !== tenantId) deny()

  const eligible = selected.filter(([code, entry]) =>
    isFeatureModuleLicensed(
      entry.definition.module,
      code,
      claims.features
    )
  )
  if (eligible.length === 0) return

  const db = await connectDatabase()
  const synced = await db.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date()
    const tenant = await tx.tenant.findFirst({
      where: { id: tenantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    })
    if (!tenant) return false

    const owner = await tx.role.findFirst({
      where: {
        tenantId,
        ownerKey: tenantId,
        code: 'OWNER',
        kind: 'TENANT',
        status: 'ACTIVE',
        archivedAt: null,
        isSystemProtected: true,
        isAssignable: false
      },
      select: { id: true }
    })
    if (!owner) return false

    const assignment = await tx.roleAssignment.findFirst({
      where: {
        tenantId,
        roleId: owner.id,
        scope: 'TENANT',
        targetKey: `TENANT:${tenantId}`,
        status: 'ACTIVE',
        revokedAt: null,
        validFrom: { lte: now },
        OR: [
          { validUntil: null },
          { validUntil: { gt: now } }
        ]
      },
      select: { id: true }
    })
    if (!assignment) return false

    for (const [code, entry] of eligible) {
      const def = entry.definition
      const expected = {
        module: def.module,
        resource: def.resource,
        action: def.action,
        riskLevel: def.riskLevel,
        allowedScope: def.allowedScope ?? 'TENANT',
        isSystemManaged: true,
        canUseOffline: def.canUseOffline ?? true,
        requiresFreshAuthentication:
          def.requiresFreshAuthentication ?? false,
        requiresOnlineApproval:
          def.requiresOnlineApproval ?? false
      } as const

      let permission = await tx.permission.findUnique({ where: { code } })
      if (!permission) {
        permission = await tx.permission.create({
          data: { code, ...expected, status: 'ACTIVE' }
        })
      } else {
        if (
          permission.module !== expected.module ||
          permission.resource !== expected.resource ||
          permission.action !== expected.action ||
          permission.riskLevel !== expected.riskLevel ||
          permission.allowedScope !== expected.allowedScope ||
          permission.isSystemManaged !== expected.isSystemManaged ||
          permission.canUseOffline !== expected.canUseOffline ||
          permission.requiresFreshAuthentication !==
            expected.requiresFreshAuthentication ||
          permission.requiresOnlineApproval !==
            expected.requiresOnlineApproval
        ) {
          throw new Error(`FEATURE_PERMISSION_INTEGRITY_ERROR:${code}`)
        }
        if (
          permission.status !== 'ACTIVE' ||
          permission.deprecatedAt !== null ||
          permission.disabledAt !== null
        ) {
          continue
        }
      }

      const grant = await tx.rolePermission.findFirst({
        where: {
          roleOwnerKey: tenantId,
          roleId: owner.id,
          permissionId: permission.id
        },
        select: { id: true }
      })
      if (!grant) {
        await tx.rolePermission.create({
          data: {
            roleOwnerKey: tenantId,
            roleId: owner.id,
            permissionId: permission.id,
            status: 'ACTIVE'
          }
        })
      }
    }

    return true
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable
  })
  if (synced) {
    const completed = provisionedByTenant.get(tenantId) ?? new Set<string>()
    for (const [code] of eligible) completed.add(code)
    provisionedByTenant.set(tenantId, completed)
  }
}

export async function ensureFeatureOwnerPermissions(
  tenantId: string,
  permissionCode?: string
): Promise<void> {
  if (permissionCode) {
    const entry = permissionEntries.get(permissionCode)
    if (!entry || LEGACY_MANIFESTS.has(entry.manifestId) || provisionedByTenant.get(tenantId)?.has(permissionCode)) return
  }
  await serialized(tenantId, () => provision(tenantId, permissionCode))
}

export async function authorizeFeatureOperation(
  context: RpcContext,
  permissionCode: string,
  scope: FeatureScope = { scope: 'TENANT' }
): Promise<AuthorizedFeatureActor> {
  if (context.principal.kind !== 'session') deny()
  const principal = context.principal
  const initial = await authSessionService.requireAuthenticated(
    context.senderId
  )
  if (
    initial.userId !== principal.userId ||
    initial.tenantId !== principal.tenantId ||
    initial.deviceId !== principal.deviceId ||
    initial.sessionId !== principal.sessionId
  ) deny()

  await ensureFeatureOwnerPermissions(principal.tenantId, permissionCode)

  const target: AuthorizationTarget = scope.scope === 'TENANT'
    ? { scope: 'TENANT', tenantId: principal.tenantId }
    : scope.scope === 'LEGAL_ENTITY'
      ? {
          scope: 'LEGAL_ENTITY',
          tenantId: principal.tenantId,
          legalEntityId: scope.legalEntityId
        }
      : {
          scope: 'BRANCH',
          tenantId: principal.tenantId,
          legalEntityId: scope.legalEntityId,
          branchId: scope.branchId
        }
  const { requireScopedPermission } = await import(
    '../../modules/auth/auth.authorization'
  )
  const current = await requireScopedPermission(
    context.senderId,
    permissionCode,
    target
  )

  if (
    current.userId !== principal.userId ||
    current.tenantId !== principal.tenantId ||
    current.deviceId !== principal.deviceId ||
    current.sessionId !== principal.sessionId
  ) deny()

  return {
    userId: current.userId,
    tenantId: current.tenantId,
    deviceId: current.deviceId,
    sessionId: current.sessionId,
    membershipId: current.membershipId
  }
}

// For bounded, read-only permission graphs. Permission checks remain live and
// are not cached across calls; callers must revalidate access before returning data.
export async function withFeatureReadChecks<T>(
  context: RpcContext,
  work: (actor: AuthorizedFeatureActor, check: (code: string, scope: FeatureScope) => Promise<void>) => Promise<T>
): Promise<T> {
  if (context.principal.kind !== 'session') deny()
  const principal = context.principal
  const { withScopedReadPermissions } = await import('../../modules/auth/auth.authorization')
  return withScopedReadPermissions(context.senderId, async (actor, check) => {
    if (actor.userId !== principal.userId || actor.tenantId !== principal.tenantId ||
      actor.deviceId !== principal.deviceId || actor.sessionId !== principal.sessionId) deny()
    return work({ userId: actor.userId, tenantId: actor.tenantId, deviceId: actor.deviceId,
      sessionId: actor.sessionId, membershipId: actor.membershipId }, async (code, scope) => {
      await ensureFeatureOwnerPermissions(actor.tenantId, code)
      const target: AuthorizationTarget = scope.scope === 'TENANT'
        ? { scope: 'TENANT', tenantId: actor.tenantId }
        : scope.scope === 'LEGAL_ENTITY'
          ? { scope: 'LEGAL_ENTITY', tenantId: actor.tenantId, legalEntityId: scope.legalEntityId }
          : { scope: 'BRANCH', tenantId: actor.tenantId, legalEntityId: scope.legalEntityId, branchId: scope.branchId }
      await check(code, target)
    })
  })
}
