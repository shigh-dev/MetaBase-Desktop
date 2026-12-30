// src/main/modules/purchasing/purchasing.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { PURCHASE_ORDER_METHODS } from '../../../shared/contracts/purchase-orders'
import { PURCHASE_ORDER_LIFECYCLE_METHODS } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { GOODS_RECEIPT_DRAFT_METHODS } from '../../../shared/contracts/goods-receipt-drafts'
import { GOODS_RECEIPT_INSPECTION_METHODS } from '../../../shared/contracts/goods-receipt-inspections'
import { GOODS_RECEIPT_POST_METHODS } from '../../../shared/contracts/goods-receipt-posting'
import { PURCHASE_INVOICE_METHODS } from '../../../shared/contracts/purchase-invoices'
import { PURCHASING_FINANCIAL_INTEGRITY_METHODS } from '../../../shared/contracts/purchasing-financial-integrity'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'

import { PURCHASE_DIRECT_METHOD, PURCHASE_DIRECT_CASH_METHOD } from '../../../shared/contracts/purchase-direct'

import { PURCHASE_SETTLEMENT_METHODS } from '../../../shared/contracts/purchase-settlement'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>('./purchasing.*.rpc.ts', {
  eager: true,
  import: 'default'
})

const expectedMethods: readonly string[] = [
  ...Object.values(PURCHASE_ORDER_METHODS),
  ...Object.values(PURCHASE_ORDER_LIFECYCLE_METHODS),
  ...Object.values(GOODS_RECEIPT_DRAFT_METHODS),
  ...Object.values(GOODS_RECEIPT_INSPECTION_METHODS),
  ...Object.values(GOODS_RECEIPT_POST_METHODS),
  ...Object.values(PURCHASE_INVOICE_METHODS),
  ...Object.values(PURCHASING_FINANCIAL_INTEGRITY_METHODS),
  PURCHASE_DIRECT_METHOD, PURCHASE_DIRECT_CASH_METHOD,
  ...Object.values(PURCHASE_SETTLEMENT_METHODS)
]

const seen = new Set<string>()
const operations: RpcOperation[] = []
if (Object.keys(rpcFiles).length !== 8 ||
  new Set(expectedMethods).size !== expectedMethods.length) {
  throw new Error('INVALID_PURCHASING_RPC_REGISTRY')
}

for (const [filename, fileOperations] of Object.entries(rpcFiles).sort(
  ([a], [b]) => a.localeCompare(b)
)) {
  if (!Array.isArray(fileOperations) || fileOperations.length === 0) {
    throw new Error(`INVALID_PURCHASING_RPC_FILE:${filename}`)
  }
  for (const operation of fileOperations) {
    if (!operation || typeof operation.method !== 'string' ||
      !operation.method.startsWith('purchasing.') ||
      operation.access !== 'session' ||
      operation.policy !== PURCHASING_RPC_GATE_PERMISSION ||
      !expectedMethods.includes(operation.method) ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function' ||
      seen.has(operation.method)) {
      throw new Error(`INVALID_PURCHASING_RPC_OPERATION:${filename}`)
    }
    seen.add(operation.method)
    operations.push(operation)
  }
}

if (seen.size !== expectedMethods.length ||
  expectedMethods.some((method) => !seen.has(method))) {
  throw new Error('INCOMPLETE_PURCHASING_RPC_REGISTRY')
}

export default defineBackendModule({ id: 'purchasing', operations })
