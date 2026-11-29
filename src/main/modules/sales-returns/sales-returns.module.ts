// src/main/modules/sales-returns/sales-returns.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { SALES_RETURNS_RPC_GATE } from './sales-returns.access'
import { SALES_RETURN_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURN_INSPECTION_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { SALES_RETURN_READINESS_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-readiness'

import { SALES_RETURN_SOURCE_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-sources'
import { SALES_RETURN_CREDIT_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'

import { SALES_RETURN_POSTING_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-posting'

const files = import.meta.glob<readonly RpcOperation[]>('./sales-returns*.rpc.ts', {
  eager: true, import: 'default'
})
const expectedFiles = new Set([
  './sales-returns.rpc.ts', './sales-returns.inspection.rpc.ts',
  './sales-returns.readiness.rpc.ts'
])
const expectedMethods: readonly string[] = [
  ...Object.values(SALES_RETURN_METHODS),
  ...Object.values(SALES_RETURN_INSPECTION_METHODS),
  ...Object.values(SALES_RETURN_READINESS_METHODS),
  ...Object.values(SALES_RETURN_SOURCE_METHODS),
  ...Object.values(SALES_RETURN_CREDIT_METHODS),
  ...Object.values(SALES_RETURN_POSTING_METHODS)
]
const methods = new Set(expectedMethods)
if (Object.keys(files).length !== expectedFiles.size || methods.size !== expectedMethods.length)
  throw new Error('INVALID_SALES_RETURN_RPC_REGISTRY')
const seen = new Set<string>()
const operations: RpcOperation[] = []
for (const [path, entries] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
  if (!expectedFiles.has(path) || !Array.isArray(entries) || entries.length === 0)
    throw new Error(`INVALID_SALES_RETURN_RPC_FILE:${path}`)
  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
        !entry.method.startsWith('sales-returns.') || !methods.has(entry.method) ||
        entry.access !== 'session' || entry.policy !== SALES_RETURNS_RPC_GATE ||
        typeof entry.validate !== 'function' || typeof entry.handle !== 'function' ||
        seen.has(entry.method)) throw new Error(`INVALID_SALES_RETURN_RPC_OPERATION:${path}`)
    operations.push(entry)
    seen.add(entry.method)
  }
}
if (seen.size !== methods.size || expectedMethods.some(method => !seen.has(method)))
  throw new Error('INCOMPLETE_SALES_RETURN_RPC_REGISTRY')
export default defineBackendModule({ id: 'sales-returns', operations })
