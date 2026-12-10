// src\main\modules\accounting\accounting.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { ACCOUNTING_ACCOUNT_METHODS } from '../../../shared/contracts/accounting/ledger-accounts'
import { ACCOUNTING_PERIOD_METHODS } from '../../../shared/contracts/accounting/accounting-periods'
import { ACCOUNTING_JOURNAL_METHODS } from '../../../shared/contracts/accounting/journal-drafts'
import { ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS } from
  '../../../shared/contracts/accounting/ledger-account-lifecycle'
import { ACCOUNTING_PERIOD_LIFECYCLE_METHODS } from
  '../../../shared/contracts/accounting/accounting-period-lifecycle'
import { ACCOUNTING_POSTING_METHODS } from
  '../../../shared/contracts/accounting/journal-posting-readiness'
import { ACCOUNTING_RULE_METHODS } from '../../../shared/contracts/accounting/posting-rules'
import { ACCOUNTING_JOURNAL_INTEGRITY_METHODS } from
  '../../../shared/contracts/accounting/journal-integrity'
import { ACCOUNTING_SOURCE_METHODS } from
  '../../../shared/contracts/accounting/accounting-source-readiness'
import { ACCOUNTING_OVERVIEW_METHODS } from
  '../../../shared/contracts/accounting/accounting-overview'
import { ACCOUNTING_POSTED_LEDGER_METHODS } from
  '../../../shared/contracts/accounting/accounting-posted-ledger'
import { ACCOUNTING_TRIAL_BALANCE_METHODS } from
  '../../../shared/contracts/accounting/accounting-trial-balance'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./accounting.*.rpc.ts', {
  eager: true, import: 'default'
})
const expectedFiles = new Set([
  './accounting.accounts.rpc.ts',
  './accounting.periods.rpc.ts',
  './accounting.journals.rpc.ts',
  './accounting.accounts.lifecycle.rpc.ts',
  './accounting.periods.lifecycle.rpc.ts',
  './accounting.posting.readiness.rpc.ts',
  './accounting.rules.rpc.ts',
  './accounting.journals.integrity.rpc.ts',
  './accounting.sources.rpc.ts',
  './accounting.overview.rpc.ts',
  './accounting.posted-ledger.rpc.ts',
  './accounting.trial-balance.rpc.ts'
])
const expectedMethods: readonly string[] = [
  ...Object.values(ACCOUNTING_ACCOUNT_METHODS),
  ...Object.values(ACCOUNTING_PERIOD_METHODS),
  ...Object.values(ACCOUNTING_JOURNAL_METHODS),
  ...Object.values(ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS),
  ...Object.values(ACCOUNTING_PERIOD_LIFECYCLE_METHODS),
  ...Object.values(ACCOUNTING_POSTING_METHODS),
  ...Object.values(ACCOUNTING_RULE_METHODS),
  ...Object.values(ACCOUNTING_JOURNAL_INTEGRITY_METHODS),
  ...Object.values(ACCOUNTING_SOURCE_METHODS),
  ...Object.values(ACCOUNTING_OVERVIEW_METHODS),
  ...Object.values(ACCOUNTING_POSTED_LEDGER_METHODS),
  ...Object.values(ACCOUNTING_TRIAL_BALANCE_METHODS)
]
const expectedSet = new Set(expectedMethods)
if (expectedSet.size !== expectedMethods.length ||
    Object.keys(rpcFiles).length !== expectedFiles.size) {
  throw new Error('INVALID_ACCOUNTING_RPC_REGISTRY')
}
const operations: RpcOperation[] = []
const seen = new Set<string>()
for (const [path, entries] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (!expectedFiles.has(path) || !Array.isArray(entries) || entries.length === 0)
    throw new Error(`INVALID_ACCOUNTING_RPC_FILE:${path}`)
  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
        !entry.method.startsWith('accounting.') || !expectedSet.has(entry.method) ||
        entry.access !== 'session' || entry.policy !== ACCOUNTING_RPC_GATE_PERMISSION ||
        typeof entry.validate !== 'function' || typeof entry.handle !== 'function' ||
        seen.has(entry.method)) throw new Error(`INVALID_ACCOUNTING_RPC_OPERATION:${path}`)
    seen.add(entry.method)
    operations.push(entry)
  }
}
if (seen.size !== expectedSet.size || expectedMethods.some(method => !seen.has(method)))
  throw new Error('INCOMPLETE_ACCOUNTING_RPC_REGISTRY')
export default defineBackendModule({ id: 'accounting', operations })
