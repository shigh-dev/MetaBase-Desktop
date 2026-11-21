import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { INVENTORY_INTEGRITY_METHODS, isInventoryIntegrityRequest } from '../../../shared/contracts/inventory-integrity'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryIntegrityService } from './inventory.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: INVENTORY_INTEGRITY_METHODS.CHECK,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isInventoryIntegrityRequest,
    handle: (context, input) => inventoryIntegrityService.check(context, input) })
]
export default operations
