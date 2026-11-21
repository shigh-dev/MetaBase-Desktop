import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_MOVEMENT_METHODS,
  isStockMovementIdRequest, isStockMovementListRequest } from '../../../shared/contracts/stock-movements'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryMovementsService } from './inventory.movements.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: STOCK_MOVEMENT_METHODS.LIST,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockMovementListRequest,
    handle: (context, input) => inventoryMovementsService.list(context, input)
  }),
  defineRpcOperation({
    method: STOCK_MOVEMENT_METHODS.GET,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockMovementIdRequest,
    handle: (context, input) => inventoryMovementsService.get(context, input)
  })
]

export default operations
