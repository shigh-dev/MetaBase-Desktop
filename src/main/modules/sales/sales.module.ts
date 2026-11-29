// src/main/modules/sales/sales.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { SALES_ORDER_METHODS } from '../../../shared/contracts/sales/sales-orders'
import { SALES_ORDER_LIFECYCLE_METHODS } from '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import { SALES_ORDER_RESERVATION_METHODS } from '../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { SALES_DELIVERY_METHODS } from '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { SALES_DELIVERY_POSTING_METHODS } from '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import { SALES_INVOICE_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { SALES_INVOICE_READINESS_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { SALES_INTEGRITY_METHODS } from '../../../shared/contracts/sales/sales-integrity/sales-integrity'

import { SALES_ACCOUNTING_SETUP_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import { SALES_SETTLEMENT_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { SALES_SETTLEMENT_SETUP_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import { SALES_DIRECT_METHODS } from '../../../shared/contracts/sales/sales-direct'
import { SALES_REGISTER_METHODS } from '../../../shared/contracts/sales/sales-register'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./sales.*.rpc.ts', {
  eager: true, import: 'default'
})

const expectedFiles = new Set([
  './sales.orders.rpc.ts', './sales.orders.lifecycle.rpc.ts',
  './sales.orders.reservations.rpc.ts', './sales.deliveries.draft.rpc.ts',
  './sales.deliveries.posting.rpc.ts', './sales.invoices.draft.rpc.ts',
  './sales.invoices.readiness.rpc.ts', './sales.integrity.rpc.ts'
])
const expectedMethods: readonly string[] = [
  ...Object.values(SALES_ORDER_METHODS),
  ...Object.values(SALES_ORDER_LIFECYCLE_METHODS),
  ...Object.values(SALES_ORDER_RESERVATION_METHODS),
  ...Object.values(SALES_DELIVERY_METHODS),
  ...Object.values(SALES_DELIVERY_POSTING_METHODS),
  ...Object.values(SALES_INVOICE_METHODS),
  ...Object.values(SALES_INVOICE_READINESS_METHODS),
  ...Object.values(SALES_INTEGRITY_METHODS),
  ...Object.values(SALES_ACCOUNTING_SETUP_METHODS),
  ...Object.values(SALES_SETTLEMENT_METHODS),
  ...Object.values(SALES_SETTLEMENT_SETUP_METHODS),
  ...Object.values(SALES_DIRECT_METHODS),
  ...Object.values(SALES_REGISTER_METHODS)
]
const methods = new Set(expectedMethods)
if (Object.keys(rpcFiles).length !== expectedFiles.size ||
    methods.size !== expectedMethods.length) {
  throw new Error('INVALID_SALES_RPC_REGISTRY')
}
const operations: RpcOperation[] = []
const seen = new Set<string>()
for (const [filename, entries] of Object.entries(rpcFiles).sort(
  ([left], [right]) => left.localeCompare(right)
)) {
  if (!expectedFiles.has(filename) || !Array.isArray(entries) || entries.length === 0) {
    throw new Error(`INVALID_SALES_RPC_FILE:${filename}`)
  }
  for (const entry of entries) {
    if (!entry || typeof entry.method !== 'string' ||
        !entry.method.startsWith('sales.') ||
        !methods.has(entry.method) || seen.has(entry.method) ||
        entry.access !== 'session' || entry.policy !== SALES_RPC_GATE_PERMISSION ||
        typeof entry.validate !== 'function' || typeof entry.handle !== 'function') {
      throw new Error(`INVALID_SALES_RPC_OPERATION:${filename}`)
    }
    seen.add(entry.method)
    operations.push(entry)
  }
}
if (seen.size !== methods.size || expectedMethods.some((method) => !seen.has(method))) {
  throw new Error('INCOMPLETE_SALES_RPC_REGISTRY')
}
export default defineBackendModule({ id: 'sales', operations })
