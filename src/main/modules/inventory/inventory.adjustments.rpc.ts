import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_ADJUSTMENT_METHODS, isStockAdjustmentListRequest,
  isStockAdjustmentIdRequest } from '../../../shared/contracts/stock-adjustments-counts'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryAdjustmentsService } from './inventory.adjustments.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: STOCK_ADJUSTMENT_METHODS.LIST,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockAdjustmentListRequest,
    handle: (context, input) => inventoryAdjustmentsService.list(context, input) }),
  defineRpcOperation({ method: STOCK_ADJUSTMENT_METHODS.GET,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockAdjustmentIdRequest,
    handle: (context, input) => inventoryAdjustmentsService.get(context, input) })
]
export default operations
