// src/main/modules/pricing/pricing.module.ts
// Only this module entry is discovered by the central backend registry.
// Feature-local *.rpc.ts files are collected here automatically.

/// <reference types="vite/client" />

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>(
  './pricing.*.rpc.ts',
  { eager: true, import: 'default' }
)

const operations: RpcOperation[] = []
const methods = new Set<string>()

for (const [file, registered] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (!Array.isArray(registered) || registered.length === 0) {
    throw new Error(`INVALID_PRICING_RPC_FILE:${file}`)
  }

  for (const operation of registered) {
    if (
      !operation ||
      typeof operation.method !== 'string' ||
      !operation.method.startsWith('pricing.') ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function' ||
      operation.access !== 'session' ||
      typeof operation.policy !== 'string' ||
      operation.policy.length === 0
    ) {
      throw new Error(`INVALID_PRICING_RPC_OPERATION:${file}`)
    }

    if (methods.has(operation.method)) {
      throw new Error(`DUPLICATE_PRICING_RPC_METHOD:${operation.method}`)
    }

    methods.add(operation.method)
    operations.push(operation)
  }
}

export default defineBackendModule({
  id: 'pricing',
  operations
})
