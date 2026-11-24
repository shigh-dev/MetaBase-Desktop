// src\renderer\src\app\router.tsx

import { lazy, Suspense, useEffect, useState } from 'react'

import type { ComponentType, ReactNode } from 'react'

import { createHashRouter, Navigate, redirect, RouterProvider } from 'react-router'

export type RendererRouteAccess = 'public' | 'setup' | 'session'

export interface RendererFeatureRoute {
  path: string
  access: RendererRouteAccess
  load: () => Promise<{
    default: ComponentType
  }>
}

export interface RendererFeature {
  id: string
  routes: RendererFeatureRoute[]
}

export function defineRendererFeature<T extends RendererFeature>(feature: T): T {
  return feature
}

type StartupState =
  | 'REGISTRATION_REQUIRED'
  | 'LICENSE_REQUIRED'
  | 'LOGIN_REQUIRED'
  | 'LOCK_REQUIRED'
  | 'APP_READY'
  | 'BLOCKED'

interface StartupResult {
  state: StartupState
  checkedAt: string
  reason: string | null
}

type GateState = 'checking' | 'allowed' | 'blocked'

const STARTUP_DESTINATIONS: Record<StartupState, string> = {
  REGISTRATION_REQUIRED: '/registration',
  LICENSE_REQUIRED: '/license',
  LOGIN_REQUIRED: '/login',
  LOCK_REQUIRED: '/lock',
  APP_READY: '/workspace',
  BLOCKED: '/startup'
}

const KNOWN_STATES = new Set<StartupState>(Object.keys(STARTUP_DESTINATIONS) as StartupState[])

function isStartupResult(value: unknown): value is StartupResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }

  const result = value as Record<string, unknown>

  return (
    typeof result.state === 'string' &&
    KNOWN_STATES.has(result.state as StartupState) &&
    typeof result.checkedAt === 'string' &&
    (result.reason === null || typeof result.reason === 'string')
  )
}

function isRouteAllowed(path: string, access: RendererRouteAccess, state: StartupState): boolean {
  if (state === 'BLOCKED') {
    return false
  }

  switch (path) {
    case '/registration':
      return state === 'REGISTRATION_REQUIRED'

    case '/license':
      return state === 'LICENSE_REQUIRED'

    case '/login':
      return state === 'LOGIN_REQUIRED'

    case '/lock':
      return state === 'LOCK_REQUIRED'

    case '/workspace':
      return state === 'APP_READY'
  }

  switch (access) {
    case 'setup':
      return state === 'REGISTRATION_REQUIRED'

    case 'session':
      return state === 'APP_READY'

    case 'public':
      return true

    default:
      return false
  }
}

interface RouteGateProps {
  path: string
  access: RendererRouteAccess
  children: ReactNode
}

function RouteGate({ path, access, children }: RouteGateProps): React.JSX.Element | null {
  const [state, setState] = useState<GateState>('checking')

  const [destination, setDestination] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    if (path === '/startup') {
      setDestination(null)
      setState('allowed')
      return
    }

    setDestination(null)
    setState('checking')

    const inspect = async (): Promise<void> => {
      try {
        const result = await window.api.rpc.invoke<unknown>('startup.status', null)

        if (!active) return

        if (!isStartupResult(result)) {
          setDestination('/startup')
          setState('blocked')
          return
        }

        if (isRouteAllowed(path, access, result.state)) {
          setDestination(null)
          setState('allowed')
          return
        }

        setDestination(STARTUP_DESTINATIONS[result.state])

        setState('blocked')
      } catch {
        if (!active) return

        setDestination('/startup')
        setState('blocked')
      }
    }

    void inspect()

    return () => {
      active = false
    }
  }, [path, access])

  if (state === 'checking') {
    return null
  }

  if (state === 'blocked') {
    return <Navigate to={destination ?? '/startup'} replace />
  }

  return <>{children}</>
}

const featureModules = import.meta.glob<RendererFeature>('../features/*/routes.tsx', {
  eager: true,
  import: 'default'
})

const features = Object.values(featureModules)

const WorkspaceRoot = lazy(async () => {
  const module = await import('../features/workspace/WorkspaceLayout')
  return { default: module.WorkspaceRoot }
})

async function verifySessionRoute(): Promise<Response | null> {
  try {
    const result = await window.api.rpc.invoke<unknown>('startup.status', null)

    if (!isStartupResult(result)) {
      return redirect('/startup')
    }

    if (result.state !== 'APP_READY') {
      return redirect(STARTUP_DESTINATIONS[result.state])
    }

    return null
  } catch {
    return redirect('/startup')
  }
}

interface FeatureRouteEntry {
  path: string
  element: React.JSX.Element
  loader?: typeof verifySessionRoute
}

function buildFeatureRoutes(): {
  publicRoutes: FeatureRouteEntry[]
  sessionRoutes: FeatureRouteEntry[]
} {
  const registeredPaths = new Set<string>()
  const publicRoutes: FeatureRouteEntry[] = []
  const sessionRoutes: FeatureRouteEntry[] = []

  for (const feature of features) {
    if (!feature || typeof feature.id !== 'string' || !Array.isArray(feature.routes)) {
      throw new Error('Invalid MetaBase renderer feature')
    }

    for (const route of feature.routes) {
      if (!route.path.startsWith('/') || route.path === '/' || registeredPaths.has(route.path)) {
        throw new Error('Invalid or duplicate renderer route')
      }

      if (route.access !== 'public' && route.access !== 'setup' && route.access !== 'session') {
        throw new Error('Invalid renderer route access')
      }

      registeredPaths.add(route.path)

      const Page = lazy(route.load)

      if (route.access === 'session') {
        sessionRoutes.push({
          path: route.path,
          loader: verifySessionRoute,
          element: <Page />
        })
      } else {
        publicRoutes.push({
          path: route.path,
          element: (
            <RouteGate path={route.path} access={route.access}>
              <Suspense fallback={null}>
                <Page />
              </Suspense>
            </RouteGate>
          )
        })
      }
    }
  }

  if (!registeredPaths.has('/startup')) {
    throw new Error('MetaBase startup route is missing')
  }

  return { publicRoutes, sessionRoutes }
}

const { publicRoutes, sessionRoutes } = buildFeatureRoutes()

const router = createHashRouter([
  {
    path: '/',
    element: <Navigate to="/startup" replace />
  },
  ...publicRoutes,
  {
    id: 'authenticated-workspace',
    element: (
      <Suspense fallback={null}>
        <WorkspaceRoot />
      </Suspense>
    ),
    children: sessionRoutes
  },
  {
    path: '*',
    element: <Navigate to="/startup" replace />
  }
])

export function AppRouter(): React.JSX.Element {
  return <RouterProvider router={router} />
}

export default AppRouter
