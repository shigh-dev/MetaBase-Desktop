// src/main/modules/dashboard/dashboard.module.ts

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>(
  './dashboard.*.rpc.ts',
  { eager: true, import: 'default' }
)

const operations: RpcOperation[] = []
const methods = new Set<string>()

for (const [path, entries] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(`INVALID_DASHBOARD_RPC_FILE:${path}`)
  }

  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
      !entry.method.startsWith('dashboard.') || methods.has(entry.method) ||
      entry.access !== 'session' || entry.policy !== DASHBOARD_RPC_GATE_PERMISSION ||
      typeof entry.validate !== 'function' || typeof entry.handle !== 'function') {
      throw new Error(`INVALID_DASHBOARD_RPC_OPERATION:${path}`)
    }

    methods.add(entry.method)
    operations.push(entry)
  }
}

if (operations.length === 0) throw new Error('EMPTY_DASHBOARD_RPC_REGISTRY')

export default defineBackendModule({ id: 'dashboard', operations: Object.freeze(operations) })
