// src/main/modules/warehouses/warehouses.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import { defineBackendModule } from '../../platform/modules/registry'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./warehouses.*.rpc.ts', {
  eager: true,
  import: 'default'
})

const operations: RpcOperation[] = []
const methods = new Set<string>()

for (const [file, registered] of Object.entries(rpcFiles).sort(([left], [right]) =>
  left.localeCompare(right)
)) {
  if (!Array.isArray(registered) || registered.length === 0) {
    throw new Error(`INVALID_WAREHOUSES_RPC_FILE:${file}`)
  }

  for (const operation of registered) {
    if (
      !operation ||
      typeof operation.method !== 'string' ||
      !operation.method.startsWith('warehouses.') ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function' ||
      operation.access !== 'session' ||
      operation.policy !== 'warehouses.rpc.access'
    ) {
      throw new Error(`INVALID_WAREHOUSES_RPC_OPERATION:${file}`)
    }

    if (methods.has(operation.method)) {
      throw new Error(`DUPLICATE_WAREHOUSES_RPC_METHOD:${operation.method}`)
    }

    methods.add(operation.method)
    operations.push(operation)
  }
}

const EXPECTED_METHODS = [
  'warehouses.core.list',
  'warehouses.core.get',
  'warehouses.core.create',
  'warehouses.core.update',
  'warehouses.core.status',
  'warehouses.core.preview',
  'warehouses.core.central',

  'warehouses.locations.list',
  'warehouses.locations.get',
  'warehouses.locations.create',
  'warehouses.locations.update',
  'warehouses.locations.status',

  'warehouses.bins.list',
  'warehouses.bins.get',
  'warehouses.bins.create',
  'warehouses.bins.update',
  'warehouses.bins.status',

  'warehouses.integrity.check'
] as const

if (
  methods.size !== EXPECTED_METHODS.length ||
  EXPECTED_METHODS.some((method) => !methods.has(method))
) {
  throw new Error('INCOMPLETE_WAREHOUSES_RPC_MANIFEST')
}

export default defineBackendModule({
  id: 'warehouses',
  operations
})
