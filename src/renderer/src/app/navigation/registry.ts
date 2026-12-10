// src/renderer/src/app/navigation/registry.ts

/// <reference types="vite/client" />

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import type {
  NavigationFeature,
  NavigationItem,
  NavigationPermission,
  NavigationPermissionRequirement
} from './types'

interface RouteManifest {
  readonly id: string
  readonly routes: readonly {
    readonly path: string
    readonly access: string
  }[]
}

const navigationModules =
  import.meta.glob<NavigationFeature>(
    ['../../features/*/navigation.ts', '!../../features/accounting/navigation.ts', '!../../features/reporting/navigation.ts'],
    {
      eager: true,
      import: 'default'
    }
  )

const routeModules =
  import.meta.glob<RouteManifest>(
    ['../../features/*/routes.tsx', '!../../features/accounting/routes.tsx', '!../../features/reporting/routes.tsx'],
    {
      eager: true,
      import: 'default'
    }
  )

const FEATURE_ID_PATTERN =
  /^[a-z][a-z0-9-]{1,39}$/

const ITEM_ID_PATTERN =
  /^[a-z][a-z0-9-]*$/

const PATH_PATTERN =
  /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/

const PERMISSION_PATTERN =
  /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/

const SELF_SERVICE_ROUTES = new Set([
  'workspace:/workspace',
  'settings:/settings'
])

function isValidLabel(
  value: unknown
): boolean {
  if (
    !value ||
    typeof value !== 'object'
  ) {
    return false
  }

  const label = value as Record<string, unknown>

  return ['fa', 'ps', 'en'].every(
    (language) =>
      typeof label[language] === 'string' &&
      label[language].trim().length > 0 &&
      label[language].length <= 100
  )
}

function validatePermission(
  featureId: string,
  item: NavigationItem
): void {
  if (item.permission === null) {
    const key = `${featureId}:${item.path}`

    if (!SELF_SERVICE_ROUTES.has(key)) {
      throw new Error(
        `NAVIGATION_PERMISSION_REQUIRED:${featureId}:${item.id}`
      )
    }

    return
  }

  const permission = item.permission
  const validSingle = (entry: NavigationPermissionRequirement): boolean =>
    typeof entry.code === 'string' && PERMISSION_PATTERN.test(entry.code) &&
    entry.code.length <= 96 &&
    (entry.scope === undefined || entry.scope === 'TENANT' ||
      entry.scope === 'LEGAL_ENTITY' || entry.scope === 'BRANCH')
  const alternatives = permission?.anyOf
  if (!permission || !validSingle(permission) ||
    (alternatives !== undefined && (
      !Array.isArray(alternatives) || alternatives.length === 0 ||
      alternatives.length > 8 ||
      !alternatives.every(entry => entry && typeof entry === 'object' && validSingle(entry)) ||
      new Set([permission.code, ...alternatives.map(entry => entry.code)]).size !== alternatives.length + 1
    ))) {
    throw new Error(`INVALID_NAVIGATION_PERMISSION:${featureId}:${item.id}`)
  }
}

function discoverNavigation():
  readonly NavigationFeature[] {
  const features: NavigationFeature[] = []

  const featureIds = new Set<string>()
  const itemIds = new Set<string>()
  const paths = new Set<string>()

  const entries =
    Object.entries(navigationModules).sort(
      ([left], [right]) =>
        left.localeCompare(right)
    )

  for (const [sourcePath, feature] of entries) {
    if (
      !feature ||
      typeof feature.id !== 'string' ||
      !FEATURE_ID_PATTERN.test(feature.id) ||
      !Number.isSafeInteger(feature.order) ||
      feature.order < 0 ||
      !isValidLabel(feature.label) ||
      (
        typeof feature.icon !== 'object' &&
        typeof feature.icon !== 'function'
      ) ||
      !Array.isArray(feature.items) ||
      feature.items.length === 0
    ) {
      throw new Error(
        `INVALID_NAVIGATION_FEATURE:${sourcePath}`
      )
    }

    const expectedPath =
      `../../features/${feature.id}/navigation.ts`

    if (
      sourcePath !== expectedPath ||
      featureIds.has(feature.id)
    ) {
      throw new Error(
        `INVALID_NAVIGATION_PATH:${sourcePath}`
      )
    }

    const routeManifestPath =
      `../../features/${feature.id}/routes.tsx`

    const routeManifest =
      routeModules[routeManifestPath]

    if (
      !routeManifest ||
      routeManifest.id !== feature.id ||
      !Array.isArray(routeManifest.routes)
    ) {
      throw new Error(
        `NAVIGATION_ROUTES_MISSING:${feature.id}`
      )
    }

    featureIds.add(feature.id)

    for (const item of feature.items) {
      if (
        !item ||
        typeof item.id !== 'string' ||
        !ITEM_ID_PATTERN.test(item.id) ||
        typeof item.path !== 'string' ||
        !PATH_PATTERN.test(item.path) ||
        !isValidLabel(item.label)
      ) {
        throw new Error(
          `INVALID_NAVIGATION_ITEM:${feature.id}`
        )
      }

      const uniqueId =
        `${feature.id}:${item.id}`

      if (
        itemIds.has(uniqueId) ||
        paths.has(item.path)
      ) {
        throw new Error(
          `DUPLICATE_NAVIGATION_ITEM:${uniqueId}`
        )
      }

      validatePermission(feature.id, item)

      const routeExists =
        routeManifest.routes.some(
          (route) =>
            route.path === item.path &&
            route.access === 'session'
        )

      if (!routeExists) {
        throw new Error(
          `NAVIGATION_ROUTE_NOT_FOUND:${item.path}`
        )
      }

      itemIds.add(uniqueId)
      paths.add(item.path)
    }

    features.push(feature)
  }

  features.sort(
    (left, right) =>
      left.order - right.order ||
      left.id.localeCompare(right.id)
  )

  return Object.freeze(features)
}

const NAVIGATION_FEATURES =
  discoverNavigation()

export function getNavigationFeatures():
  readonly NavigationFeature[] {
  return NAVIGATION_FEATURES
}

export function hasNavigationPermission(
  context: WorkspaceContextResult,
  required: NavigationPermission | null
): boolean {
  if (required === null) {
    return true
  }

  const activeBranch =
    context.branches.find(
      (branch) =>
        branch.id === context.activeBranchId
    )

  const activeLegalEntityId =
    activeBranch?.legalEntityId ??
    (
      context.device.branchId === null
        ? context.device.legalEntityId
        : null
    )

  const matchesOne = (single: NavigationPermissionRequirement): boolean => context.permissions.some(
    (permission) => {
      if (
        permission.code !== single.code
      ) {
        return false
      }

      const matchesEntity =
        activeLegalEntityId !== null &&
        permission.legalEntityId ===
          activeLegalEntityId

      const matchesBranch =
        activeBranch !== undefined &&
        permission.branchId === activeBranch.id &&
        permission.legalEntityId ===
          activeBranch.legalEntityId

      if (single.scope === 'TENANT') {
        return permission.scope === 'TENANT'
      }

      if (
        single.scope === 'LEGAL_ENTITY'
      ) {
        return (
          permission.scope === 'TENANT' ||
          (
            permission.scope === 'LEGAL_ENTITY' &&
            matchesEntity
          )
        )
      }

      if (single.scope === 'BRANCH') {
        return (
          activeBranch !== undefined &&
          (
            permission.scope === 'TENANT' ||
            (
              permission.scope === 'LEGAL_ENTITY' &&
              matchesEntity
            ) ||
            (
              permission.scope === 'BRANCH' &&
              matchesBranch
            )
          )
        )
      }

      return (
        permission.scope === 'TENANT' ||
        (
          permission.scope === 'LEGAL_ENTITY' &&
          matchesEntity
        ) ||
        (
          permission.scope === 'BRANCH' &&
          matchesBranch
        )
      )
    }
  )
  return matchesOne(required) || (required.anyOf?.some(matchesOne) ?? false)
}

export interface VisibleNavigationFeature {
  readonly feature: NavigationFeature
  readonly items: readonly NavigationItem[]
}

export function getVisibleNavigation(
  context: WorkspaceContextResult
): readonly VisibleNavigationFeature[] {
  return NAVIGATION_FEATURES.flatMap(
    (feature) => {
      const items = feature.items.filter(
        (item) =>
          hasNavigationPermission(
            context,
            item.permission
          )
      )

      return items.length > 0
        ? [{ feature, items }]
        : []
    }
  )
}