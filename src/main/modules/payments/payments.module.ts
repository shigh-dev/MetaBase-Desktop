// src/main/modules/payments/payments.module.ts

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'

import { PAYMENT_METHOD_METHODS } from '../../../shared/contracts/payments/payment-methods'
import { PARTY_SETTLEMENT_METHODS } from '../../../shared/contracts/payments/party-settlements'
import { CUSTOMER_DEBT_METHODS } from '../../../shared/contracts/payments/customer-debts'
import { PAYMENT_RECEIPT_METHODS } from '../../../shared/contracts/payments/payment-receipts'
import { PAYMENT_DISBURSEMENT_METHODS } from '../../../shared/contracts/payments/payment-disbursements'
import { PAYMENT_LIFECYCLE_METHODS } from '../../../shared/contracts/payments/payment-lifecycle'
import { PAYMENT_ALLOCATION_METHODS } from '../../../shared/contracts/payments/payment-allocations'
import { PAYMENT_CASH_METHODS } from '../../../shared/contracts/payments/cash-reconciliation'
import { PAYMENT_REFUND_METHODS } from '../../../shared/contracts/payments/payment-refunds'
import { PAYMENT_REVERSAL_METHODS } from '../../../shared/contracts/payments/payment-reversals'
import { PAYMENT_HISTORY_METHODS } from '../../../shared/contracts/payments/payment-history'

import {
  PAYMENT_RECONCILIATION_METHODS,
  PAYMENT_INTEGRITY_METHODS
} from '../../../shared/contracts/payments/payment-reconciliation'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>(
  './payments.*.rpc.ts',
  {
    eager: true,
    import: 'default'
  }
)

const expectedFiles = new Set([
  './payments.methods.rpc.ts',
  './payments.customer-debts.rpc.ts',
  './payments.party-settlements.rpc.ts',
  './payments.receipts.rpc.ts',
  './payments.disbursements.rpc.ts',
  './payments.lifecycle.rpc.ts',
  './payments.allocations.rpc.ts',
  './payments.cash.rpc.ts',
  './payments.refunds.rpc.ts',
  './payments.reversals.rpc.ts',
  './payments.reconciliation.rpc.ts',
  './payments.integrity.rpc.ts'
])

const expectedMethods: readonly string[] = [
  ...Object.values(PAYMENT_METHOD_METHODS),
  ...Object.values(CUSTOMER_DEBT_METHODS),
  ...Object.values(PARTY_SETTLEMENT_METHODS),

  // MC11: Consolidated payment and receipt history.
  // These operations are registered in payments.party-settlements.rpc.ts.
  ...Object.values(PAYMENT_HISTORY_METHODS),

  ...Object.values(PAYMENT_RECEIPT_METHODS),
  ...Object.values(PAYMENT_DISBURSEMENT_METHODS),
  ...Object.values(PAYMENT_LIFECYCLE_METHODS),
  ...Object.values(PAYMENT_ALLOCATION_METHODS),

  // The cash RPC retains only branch-scoped non-POS cash exposure.
  ...Object.values(PAYMENT_CASH_METHODS),

  ...Object.values(PAYMENT_REFUND_METHODS),
  ...Object.values(PAYMENT_REVERSAL_METHODS),
  ...Object.values(PAYMENT_RECONCILIATION_METHODS),
  ...Object.values(PAYMENT_INTEGRITY_METHODS)
]

const expectedSet = new Set(expectedMethods)

if (
  expectedSet.size !== expectedMethods.length ||
  Object.keys(rpcFiles).length !== expectedFiles.size
) {
  throw new Error('INVALID_PAYMENTS_RPC_REGISTRY')
}

const operations: RpcOperation[] = []
const seen = new Set<string>()

for (const [path, entries] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (
    !expectedFiles.has(path) ||
    !Array.isArray(entries) ||
    entries.length === 0
  ) {
    throw new Error(`INVALID_PAYMENTS_RPC_FILE:${path}`)
  }

  for (const operation of entries) {
    if (
      !operation ||
      typeof operation.method !== 'string' ||
      !operation.method.startsWith('payments.') ||
      !expectedSet.has(operation.method) ||
      seen.has(operation.method) ||
      operation.access !== 'session' ||
      operation.policy !== PAYMENTS_RPC_GATE_PERMISSION ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function'
    ) {
      throw new Error(`INVALID_PAYMENTS_RPC_OPERATION:${path}`)
    }

    operations.push(operation)
    seen.add(operation.method)
  }
}

if (
  seen.size !== expectedSet.size ||
  expectedMethods.some(method => !seen.has(method))
) {
  throw new Error('INCOMPLETE_PAYMENTS_RPC_REGISTRY')
}

export default defineBackendModule({
  id: 'payments',
  operations
})
