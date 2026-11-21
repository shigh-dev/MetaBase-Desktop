import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_BALANCE_METHODS,
  isStockBalanceIdRequest, isStockBalanceListRequest } from '../../../shared/contracts/stock-balances'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryBalancesService } from './inventory.balances.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: STOCK_BALANCE_METHODS.LIST,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockBalanceListRequest,
    handle: (context, input) => inventoryBalancesService.list(context, input)
  }),
  defineRpcOperation({
    method: STOCK_BALANCE_METHODS.GET,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockBalanceIdRequest,
    handle: (context, input) => inventoryBalancesService.get(context, input)
  })
]

export default operations
