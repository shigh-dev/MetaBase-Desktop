// src/renderer/src/app/router.tsx

/// <reference types="vite/client" />

import {
  lazy,
  Suspense,
  useEffect,
  useState
} from 'react'
import type {
  ComponentType,
  ReactNode
} from 'react'
import {
  createHashRouter,
  Navigate,
  RouterProvider
} from 'react-router'
import type { RouteObject } from 'react-router'
import type { RpcAccess } from '../../../shared/contracts/rpc'
import type { BootstrapStatus } from '../../../shared/contracts/bootstrap'
import { BootstrapGate } from '../features/bootstrap/BootstrapGate'

export interface FeatureRoute {
  readonly path: string
  readonly access: RpcAccess
  readonly load: () => Promise<{
    default: ComponentType
  }>
}

export interface RendererFeature {
  readonly id: string
  readonly routes: readonly FeatureRoute[]
}

type AccessDecision = 'checking' | 'allowed' | 'denied'

const MODULE_ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/

const ROUTE_PATTERN =
  /^\/[a-z][a-z0-9-]*(?:\/(?:[a-z][a-z0-9-]*|:[A-Za-z][A-Za-z0-9_]*))*$/

const discoveredFeatures = import.meta.glob<RendererFeature>(
  '../features/*/routes.tsx',
  {
    eager: true,
    import: 'default'
  }
)

export function defineRendererFeature(
  feature: RendererFeature
): RendererFeature {
  return feature
}

function isAllowed(
  access: RpcAccess,
  status: BootstrapStatus
): boolean {
  if (access === 'public') {
    return true
  }

  if (access === 'setup') {
    return status.state === 'SETUP_REQUIRED'
  }

  return status.state === 'APP_READY'
}

function AccessGate({
  access,
  children
}: {
  access: RpcAccess
  children: ReactNode
}): React.JSX.Element | null {
  const [decision, setDecision] = useState<AccessDecision>(
    access === 'public' ? 'allowed' : 'checking'
  )

  useEffect(() => {
    if (access === 'public') {
      return
    }

    let active = true
    let sequence = 0

    const verify = (): void => {
      const requestId = ++sequence

      setDecision('checking')

      void window.api.bootstrap.getStatus()
        .then((status) => {
          if (!active || requestId !== sequence) {
            return
          }

          setDecision(
            isAllowed(access, status)
              ? 'allowed'
              : 'denied'
          )
        })
        .catch(() => {
          if (active && requestId === sequence) {
            setDecision('denied')
          }
        })
    }

    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') {
        verify()
      }
    }

    verify()

    window.addEventListener('focus', verify)
    document.addEventListener(
      'visibilitychange',
      handleVisibility
    )

    return () => {
      active = false
      sequence += 1

      window.removeEventListener('focus', verify)
      document.removeEventListener(
        'visibilitychange',
        handleVisibility
      )
    }
  }, [access])

  if (access === 'public') {
    return <>{children}</>
  }

  if (decision === 'checking') {
    return null
  }

  if (decision === 'denied') {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

function createFeatureRoutes(): RouteObject[] {
  const routes: RouteObject[] = []
  const registeredModules = new Set<string>()
  const registeredPaths = new Set<string>()

  const entries = Object.entries(discoveredFeatures).sort(
    ([left], [right]) => left.localeCompare(right)
  )

  for (const [sourcePath, feature] of entries) {
    if (
      !feature ||
      typeof feature.id !== 'string' ||
      !MODULE_ID_PATTERN.test(feature.id) ||
      !Array.isArray(feature.routes)
    ) {
      throw new Error('INVALID_RENDERER_FEATURE')
    }

    const expectedPath =
      `../features/${feature.id}/routes.tsx`

    if (sourcePath !== expectedPath) {
      throw new Error(
        `INVALID_RENDERER_FEATURE_PATH:${sourcePath}`
      )
    }

    if (registeredModules.has(feature.id)) {
      throw new Error(
        `DUPLICATE_RENDERER_FEATURE:${feature.id}`
      )
    }

    registeredModules.add(feature.id)

    for (const definition of feature.routes) {
      if (
        !definition ||
        typeof definition.path !== 'string' ||
        !ROUTE_PATTERN.test(definition.path) ||
        typeof definition.load !== 'function' ||
        (
          definition.access !== 'public' &&
          definition.access !== 'setup' &&
          definition.access !== 'session'
        )
      ) {
        throw new Error(
          `INVALID_FEATURE_ROUTE:${feature.id}`
        )
      }

      if (registeredPaths.has(definition.path)) {
        throw new Error(
          `DUPLICATE_FEATURE_ROUTE:${definition.path}`
        )
      }

      registeredPaths.add(definition.path)

      const Page = lazy(definition.load)

      routes.push({
        path: definition.path,
        element: (
          <AccessGate access={definition.access}>
            <Suspense fallback={null}>
              <Page />
            </Suspense>
          </AccessGate>
        ),
        errorElement: <BootstrapGate />
      })
    }
  }

  return routes
}

const router = createHashRouter([
  {
    path: '/',
    Component: BootstrapGate
  },
  ...createFeatureRoutes(),
  {
    path: '*',
    Component: BootstrapGate
  }
])

export function AppRouter(): React.JSX.Element {
  return <RouterProvider router={router} />
}