
// src/main/modules/inventory/inventory.module.ts
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { STOCK_MOVEMENT_METHODS } from '../../../shared/contracts/stock-movements'
import { STOCK_BALANCE_METHODS } from '../../../shared/contracts/stock-balances'
import { STOCK_TRACKING_METHODS } from '../../../shared/contracts/stock-tracking'
import { STOCK_RESERVATION_METHODS } from '../../../shared/contracts/stock-reservations'
import {
  STOCK_ADJUSTMENT_METHODS,
  STOCK_COUNT_METHODS
} from '../../../shared/contracts/stock-adjustments-counts'
import { INVENTORY_COUNT_WORKFLOW_METHODS } from '../../../shared/contracts/inventory-count-workflow'
import { INVENTORY_OWNER_COUNT_METHODS } from '../../../shared/contracts/inventory-owner-count'
import { INVENTORY_TRANSFER_METHODS } from '../../../shared/contracts/inventory-transfers'
import { INVENTORY_TRANSFER_SHIPMENTS_METHOD } from '../../../shared/contracts/inventory-shipments'
import { INVENTORY_INTEGRITY_METHODS } from '../../../shared/contracts/inventory-integrity'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { INVENTORY_OVERVIEW_METHOD } from '../../../shared/contracts/inventory-overview'
import { INVENTORY_OPENING_METHODS } from '../../../shared/contracts/inventory-opening'

const rpcFiles = import.meta.glob<readonly RpcOperation[]>(
  './inventory.*.rpc.ts',
  {
    eager: true,
    import: 'default'
  }
)

const expectedMethods = [
  ...Object.values(STOCK_MOVEMENT_METHODS),
  ...Object.values(STOCK_BALANCE_METHODS),
  INVENTORY_OVERVIEW_METHOD,
  ...Object.values(STOCK_TRACKING_METHODS),
  ...Object.values(STOCK_RESERVATION_METHODS),
  ...Object.values(STOCK_ADJUSTMENT_METHODS),
  ...Object.values(STOCK_COUNT_METHODS),
  ...Object.values(INVENTORY_COUNT_WORKFLOW_METHODS),
  ...Object.values(INVENTORY_OPENING_METHODS),
  ...Object.values(INVENTORY_OWNER_COUNT_METHODS),
  ...Object.values(INVENTORY_TRANSFER_METHODS),
  INVENTORY_TRANSFER_SHIPMENTS_METHOD,
  ...Object.values(INVENTORY_INTEGRITY_METHODS)
]

const methods = new Set<string>()
const operations: RpcOperation[] = []

if (
  new Set(expectedMethods).size !== expectedMethods.length ||
  Object.keys(rpcFiles).length !== 9
) {
  throw new Error('INVALID_INVENTORY_RPC_REGISTRY')
}

for (const [file, registered] of Object.entries(rpcFiles).sort(
  ([a], [b]) => a.localeCompare(b)
)) {
  if (
    !Array.isArray(registered) ||
    registered.length === 0
  ) {
    throw new Error(`INVALID_INVENTORY_RPC_FILE:${file}`)
  }

  for (const operation of registered) {
    if (
      !operation ||
      typeof operation.method !== 'string' ||
      !operation.method.startsWith('inventory.') ||
      operation.access !== 'session' ||
      operation.policy !== INVENTORY_RPC_GATE_PERMISSION ||
      typeof operation.validate !== 'function' ||
      typeof operation.handle !== 'function' ||
      methods.has(operation.method) ||
      !expectedMethods.includes(
        operation.method as typeof expectedMethods[number]
      )
    ) {
      throw new Error(`INVALID_INVENTORY_RPC_OPERATION:${file}`)
    }

    methods.add(operation.method)
    operations.push(operation)
  }
}

if (
  methods.size !== expectedMethods.length ||
  expectedMethods.some(method => !methods.has(method))
) {
  throw new Error('INCOMPLETE_INVENTORY_RPC_REGISTRY')
}

export default defineBackendModule({
  id: 'inventory',
  operations
})
