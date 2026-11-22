// src\main\modules\pos\pos.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { POS_TERMINAL_METHODS } from '../../../shared/contracts/pos/pos-terminals'
import { POS_SESSION_METHODS } from '../../../shared/contracts/pos/pos-sessions'
import { POS_CASH_METHODS } from '../../../shared/contracts/pos/pos-cash'
import { POS_CASH_CLOSE_METHODS } from '../../../shared/contracts/pos/pos-cash-close'
import { POS_CHECKOUT_METHODS } from '../../../shared/contracts/pos/pos-checkout'

const files = import.meta.glob<readonly RpcOperation[]>('./pos.*.rpc.ts', {
  eager: true, import: 'default'
})
const expectedFiles = new Set([
  './pos.terminals.rpc.ts', './pos.sessions.rpc.ts', './pos.cash.rpc.ts',
  './pos.cash-close.rpc.ts', './pos.checkout.rpc.ts'
])
const expectedMethods: readonly string[] = [
  ...Object.values(POS_TERMINAL_METHODS), ...Object.values(POS_SESSION_METHODS),
  ...Object.values(POS_CASH_METHODS), ...Object.values(POS_CASH_CLOSE_METHODS),
  ...Object.values(POS_CHECKOUT_METHODS)
]
const methodSet = new Set(expectedMethods)
if (Object.keys(files).length !== expectedFiles.size ||
    methodSet.size !== expectedMethods.length) throw new Error('INVALID_POS_RPC_REGISTRY')
const seen = new Set<string>()
const operations: RpcOperation[] = []
for (const [path, entries] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
  if (!expectedFiles.has(path) || !Array.isArray(entries) || entries.length === 0)
    throw new Error(`INVALID_POS_RPC_FILE:${path}`)
  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
        !entry.method.startsWith('pos.') || !methodSet.has(entry.method) ||
        entry.access !== 'session' || entry.policy !== POS_RPC_GATE_PERMISSION ||
        typeof entry.validate !== 'function' || typeof entry.handle !== 'function' ||
        seen.has(entry.method)) throw new Error(`INVALID_POS_RPC_OPERATION:${path}`)
    operations.push(entry)
    seen.add(entry.method)
  }
}
if (seen.size !== methodSet.size || expectedMethods.some(method => !seen.has(method)))
  throw new Error('INCOMPLETE_POS_RPC_REGISTRY')
export default defineBackendModule({ id: 'pos', operations })
