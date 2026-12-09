// src\main\modules\reporting\reporting.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { REPORTING_SALES_METHODS } from '../../../shared/contracts/reporting/report-sales'
import { REPORTING_PURCHASES_METHODS } from '../../../shared/contracts/reporting/report-purchases'
import { REPORTING_INVENTORY_METHODS } from '../../../shared/contracts/reporting/report-inventory'
import { REPORTING_PAYMENTS_METHODS } from '../../../shared/contracts/reporting/report-payments'
import { REPORTING_ACCOUNTING_METHODS } from '../../../shared/contracts/reporting/report-accounting'
import { REPORTING_INTEGRITY_METHODS } from '../../../shared/contracts/reporting/report-integrity'
import { REPORTING_SAVED_METHODS } from '../../../shared/contracts/reporting/saved-reports'
import { REPORTING_OUTPUT_METHODS } from '../../../shared/contracts/reporting/report-output-readiness'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./reporting.*.rpc.ts', {
  eager: true, import: 'default'
})
const expectedFiles = new Set([
  './reporting.sales.rpc.ts', './reporting.purchases.rpc.ts',
  './reporting.inventory.rpc.ts',
  './reporting.payments.rpc.ts', './reporting.accounting.rpc.ts',
  './reporting.integrity.rpc.ts', './reporting.saved.rpc.ts',
  './reporting.output.rpc.ts'
])
const expectedMethods: readonly string[] = [
  ...Object.values(REPORTING_SALES_METHODS),
  ...Object.values(REPORTING_PURCHASES_METHODS),
  ...Object.values(REPORTING_INVENTORY_METHODS),
  ...Object.values(REPORTING_PAYMENTS_METHODS),
  ...Object.values(REPORTING_ACCOUNTING_METHODS),
  ...Object.values(REPORTING_INTEGRITY_METHODS),
  ...Object.values(REPORTING_SAVED_METHODS),
  ...Object.values(REPORTING_OUTPUT_METHODS)
]
const expectedSet = new Set(expectedMethods)
const obsoletePosRpc = './reporting.pos.rpc.ts'
const actualFiles = Object.keys(rpcFiles)
const allowedFiles = new Set([...expectedFiles, obsoletePosRpc])
if (expectedMethods.length !== expectedSet.size ||
    actualFiles.filter(path => !allowedFiles.has(path)).length !== 0 ||
    expectedFiles.size !== actualFiles.filter(path => expectedFiles.has(path)).length ||
    actualFiles.length !== expectedFiles.size + Number(actualFiles.includes(obsoletePosRpc))) {
  throw new Error('INVALID_REPORTING_RPC_REGISTRY')
}
const operations: RpcOperation[] = []
const seen = new Set<string>()
for (const [path, entries] of Object.entries(rpcFiles).sort(
  ([a], [b]) => a.localeCompare(b)
)) {
  // Stage-1 compatibility: the retired RPC source may still exist on disk.
  // Never register its operation; stage 2 removes that physical file.
  if (path === obsoletePosRpc) {
    if (!Array.isArray(entries) || entries.length !== 1 ||
        entries[0]?.method !== 'reporting.pos.summary' ||
        entries[0].access !== 'session' ||
        entries[0].policy !== REPORTING_RPC_GATE_PERMISSION ||
        typeof entries[0].validate !== 'function' ||
        typeof entries[0].handle !== 'function') {
      throw new Error(`INVALID_REPORTING_RPC_FILE:${path}`)
    }
    continue
  }
  if (!expectedFiles.has(path) || !Array.isArray(entries) || entries.length === 0)
    throw new Error(`INVALID_REPORTING_RPC_FILE:${path}`)
  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
        !entry.method.startsWith('reporting.') || !expectedSet.has(entry.method) ||
        seen.has(entry.method) || entry.access !== 'session' ||
        entry.policy !== REPORTING_RPC_GATE_PERMISSION ||
        typeof entry.validate !== 'function' || typeof entry.handle !== 'function') {
      throw new Error(`INVALID_REPORTING_RPC_OPERATION:${path}`)
    }
    seen.add(entry.method)
    operations.push(entry)
  }
}
if (seen.size !== expectedSet.size || expectedMethods.some(method => !seen.has(method))) {
  throw new Error('INCOMPLETE_REPORTING_RPC_REGISTRY')
}
export default defineBackendModule({ id: 'reporting', operations })
