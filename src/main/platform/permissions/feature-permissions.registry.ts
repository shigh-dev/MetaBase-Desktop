// src/main/platform/permissions/feature-permissions.registry.ts

/// <reference types="vite/client" />

export type FeaturePermissionRisk =
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'CRITICAL'

export type FeaturePermissionScope =
  | 'TENANT'
  | 'LEGAL_ENTITY'
  | 'BRANCH'
  | 'ANY'

export interface FeaturePermissionDefinition {
  readonly code: string
  readonly module: string
  readonly resource: string
  readonly action: string
  readonly riskLevel: FeaturePermissionRisk

  readonly allowedScope?: FeaturePermissionScope
  readonly canUseOffline?: boolean
  readonly requiresFreshAuthentication?: boolean
  readonly requiresOnlineApproval?: boolean
}

export interface FeaturePermissionManifest {
  readonly id: string
  readonly definitions:
    readonly FeaturePermissionDefinition[]
}

interface FeaturePermissionModule {
  readonly default?: FeaturePermissionManifest
  readonly CATALOG_PERMISSION_DEFINITIONS?:
    readonly FeaturePermissionDefinition[]
}

export interface RegisteredFeaturePermission {
  readonly featureId: string
  readonly code: string
  readonly module: string
  readonly resource: string
  readonly action: string
  readonly riskLevel: FeaturePermissionRisk
  readonly allowedScope: FeaturePermissionScope
  readonly canUseOffline: boolean
  readonly requiresFreshAuthentication: boolean
  readonly requiresOnlineApproval: boolean
}

const FEATURE_ID_PATTERN =
  /^[a-z][a-z0-9-]{1,39}$/

const PERMISSION_PATTERN =
  /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/

const NAME_PATTERN =
  /^[a-z][a-z0-9-]*$/

const RISKS = new Set<FeaturePermissionRisk>([
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL'
])

const SCOPES = new Set<FeaturePermissionScope>([
  'TENANT',
  'LEGAL_ENTITY',
  'BRANCH',
  'ANY'
])

const modules =
  import.meta.glob<FeaturePermissionModule>(
    '../../modules/*/*.permissions.ts',
    {
      eager: true
    }
  )

function validDefinition(
  value: unknown
): value is FeaturePermissionDefinition {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return false
  }

  const definition =
    value as Record<string, unknown>

  return (
    typeof definition.code === 'string' &&
    PERMISSION_PATTERN.test(definition.code) &&
    definition.code.length <= 96 &&
    typeof definition.module === 'string' &&
    NAME_PATTERN.test(definition.module) &&
    typeof definition.resource === 'string' &&
    NAME_PATTERN.test(definition.resource) &&
    typeof definition.action === 'string' &&
    NAME_PATTERN.test(definition.action) &&
    RISKS.has(
      definition.riskLevel as FeaturePermissionRisk
    ) &&
    (
      definition.allowedScope === undefined ||
      SCOPES.has(
        definition.allowedScope as FeaturePermissionScope
      )
    ) &&
    (
      definition.canUseOffline === undefined ||
      typeof definition.canUseOffline === 'boolean'
    ) &&
    (
      definition.requiresFreshAuthentication === undefined ||
      typeof definition.requiresFreshAuthentication === 'boolean'
    ) &&
    (
      definition.requiresOnlineApproval === undefined ||
      typeof definition.requiresOnlineApproval === 'boolean'
    )
  )
}

function discoverPermissions():
  readonly RegisteredFeaturePermission[] {
  const registered: RegisteredFeaturePermission[] = []

  const featureIds = new Set<string>()
  const permissionCodes = new Set<string>()

  const entries = Object.entries(modules).sort(
    ([a], [b]) => a.localeCompare(b)
  )

  for (const [path, module] of entries) {
    const match = path.match(
      /^.*\/modules\/([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)\.permissions\.ts$/
    )

    if (!match || match[1] !== match[2]) {
      throw new Error(
        `INVALID_PERMISSION_MODULE_PATH:${path}`
      )
    }

    const featureId = match[1]

    if (
      !FEATURE_ID_PATTERN.test(featureId) ||
      featureIds.has(featureId)
    ) {
      throw new Error(
        `DUPLICATE_PERMISSION_FEATURE:${featureId}`
      )
    }

    const manifest = module.default

    const definitions =
      manifest?.definitions ??
      (
        featureId === 'catalog'
          ? module.CATALOG_PERMISSION_DEFINITIONS
          : undefined
      )

    if (
      manifest &&
      manifest.id !== featureId
    ) {
      throw new Error(
        `INVALID_PERMISSION_MANIFEST:${featureId}`
      )
    }

    if (
      !Array.isArray(definitions) ||
      definitions.length === 0
    ) {
      throw new Error(
        `MISSING_PERMISSION_DEFINITIONS:${featureId}`
      )
    }

    featureIds.add(featureId)

    for (const definition of definitions) {
      if (!validDefinition(definition)) {
        throw new Error(
          `INVALID_PERMISSION_DEFINITION:${featureId}`
        )
      }

      if (permissionCodes.has(definition.code)) {
        throw new Error(
          `DUPLICATE_PERMISSION_CODE:${definition.code}`
        )
      }

      permissionCodes.add(definition.code)

      registered.push(
        Object.freeze({
          featureId,
          code: definition.code,
          module: definition.module,
          resource: definition.resource,
          action: definition.action,
          riskLevel: definition.riskLevel,
          allowedScope:
            definition.allowedScope ?? 'TENANT',
          canUseOffline:
            definition.canUseOffline ?? true,
          requiresFreshAuthentication:
            definition.requiresFreshAuthentication ?? false,
          requiresOnlineApproval:
            definition.requiresOnlineApproval ?? false
        })
      )
    }
  }

  return Object.freeze(registered)
}

const FEATURE_PERMISSIONS = discoverPermissions()

export function getFeaturePermissions():
  readonly RegisteredFeaturePermission[] {
  return FEATURE_PERMISSIONS
}

export function getFeaturePermission(
  code: string
): RegisteredFeaturePermission | null {
  return FEATURE_PERMISSIONS.find(
    (permission) => permission.code === code
  ) ?? null
}

export function getPermissionsForFeature(
  featureId: string
): readonly RegisteredFeaturePermission[] {
  return FEATURE_PERMISSIONS.filter(
    (permission) => permission.featureId === featureId
  )
}