// src/main/platform/modules/registry.ts

/// <reference types="vite/client" />

import type { RpcOperation } from '../ipc/rpc-router'
import { RpcRouter } from '../ipc/rpc-router'

export interface BackendModule {
  readonly id: string
  readonly operations: readonly RpcOperation[]
}

const MODULE_ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/

const discoveredModules = import.meta.glob<BackendModule>(
  '../../modules/*/*.module.ts',
  {
    eager: true,
    import: 'default'
  }
)

export function defineBackendModule(
  module: BackendModule
): BackendModule {
  return module
}

export function registerBackendModules(
  router: RpcRouter
): readonly string[] {
  const registeredIds = new Set<string>()

  const entries = Object.entries(discoveredModules).sort(
    ([left], [right]) => left.localeCompare(right)
  )

  for (const [path, module] of entries) {
    if (
      !module ||
      typeof module.id !== 'string' ||
      !MODULE_ID_PATTERN.test(module.id) ||
      !Array.isArray(module.operations)
    ) {
      throw new Error('INVALID_BACKEND_MODULE')
    }

    const expectedPath =
      `../../modules/${module.id}/${module.id}.module.ts`

    if (path !== expectedPath) {
      throw new Error(`INVALID_MODULE_PATH:${path}`)
    }

    if (registeredIds.has(module.id)) {
      throw new Error(`DUPLICATE_MODULE:${module.id}`)
    }

    registeredIds.add(module.id)

    for (const operation of module.operations) {
      if (
        !operation ||
        typeof operation.method !== 'string' ||
        !operation.method.startsWith(`${module.id}.`)
      ) {
        throw new Error(
          `INVALID_MODULE_OPERATION:${module.id}`
        )
      }

      router.register(operation)
    }
  }

  return Object.freeze([...registeredIds])
}