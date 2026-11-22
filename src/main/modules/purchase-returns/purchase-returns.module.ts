// src\main\modules\purchase-returns\purchase-returns.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { PURCHASE_RETURN_DRAFT_METHODS } from '../../../shared/contracts/purchase-returns'
import { PURCHASE_RETURN_LIFECYCLE_METHODS } from '../../../shared/contracts/purchase-return-lifecycle-requests'
import { PURCHASE_RETURN_LINE_READINESS_METHODS } from '../../../shared/contracts/purchase-return-line-readiness'
import { PURCHASE_RETURN_POSTING_METHODS } from '../../../shared/contracts/purchase-return-posting'
import { PURCHASE_RETURN_CREDIT_METHODS } from '../../../shared/contracts/purchase-return-credit-readiness'
import { PURCHASE_RETURN_INTEGRITY_METHODS } from '../../../shared/contracts/purchase-return-integrity'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./purchase-returns.*.rpc.ts', {
  eager: true, import: 'default'
})

const expectedMethods: readonly string[] = [
  ...Object.values(PURCHASE_RETURN_DRAFT_METHODS),
  ...Object.values(PURCHASE_RETURN_LIFECYCLE_METHODS),
  ...Object.values(PURCHASE_RETURN_LINE_READINESS_METHODS),
  ...Object.values(PURCHASE_RETURN_POSTING_METHODS),
  ...Object.values(PURCHASE_RETURN_CREDIT_METHODS),
  ...Object.values(PURCHASE_RETURN_INTEGRITY_METHODS)
]

const expectedFiles = new Set([
  './purchase-returns.draft.rpc.ts',
  './purchase-returns.lifecycle.rpc.ts',
  './purchase-returns.lines.rpc.ts',
  './purchase-returns.posting.rpc.ts',
  './purchase-returns.credit.rpc.ts',
  './purchase-returns.integrity.rpc.ts'
])

const operations: RpcOperation[] = []
const seen = new Set<string>()
if (expectedFiles.size !== 6 || Object.keys(rpcFiles).length !== expectedFiles.size ||
  new Set(expectedMethods).size !== expectedMethods.length) {
  throw new Error('INVALID_PURCHASE_RETURN_RPC_REGISTRY')
}

for (const [filename, fileOperations] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (!expectedFiles.has(filename) || !Array.isArray(fileOperations) ||
    fileOperations.length < 1) throw new Error(`INVALID_PURCHASE_RETURN_RPC_FILE:${filename}`)
  for (const operation of fileOperations) {
    if (!operation || typeof operation.method !== 'string' ||
      !operation.method.startsWith('purchase-returns.') ||
      operation.access !== 'session' ||
      operation.policy !== PURCHASE_RETURNS_RPC_GATE_PERMISSION ||
      !expectedMethods.includes(operation.method) ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function' || seen.has(operation.method)) {
      throw new Error(`INVALID_PURCHASE_RETURN_RPC_OPERATION:${filename}`)
    }
    seen.add(operation.method)
    operations.push(operation)
  }
}

if (seen.size !== expectedMethods.length ||
  expectedMethods.some((method) => !seen.has(method))) {
  throw new Error('INCOMPLETE_PURCHASE_RETURN_RPC_REGISTRY')
}

export default defineBackendModule({ id: 'purchase-returns', operations })
