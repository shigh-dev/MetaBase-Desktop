import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_TRACKING_METHODS, isStockLotListRequest, isStockLotIdRequest,
  isSerialNumberListRequest, isSerialNumberIdRequest } from '../../../shared/contracts/stock-tracking'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryTrackingService } from './inventory.tracking.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: STOCK_TRACKING_METHODS.LOT_LIST, access: 'session',
    policy: INVENTORY_RPC_GATE_PERMISSION, validate: isStockLotListRequest,
    handle: (context, input) => inventoryTrackingService.listLots(context, input) }),
  defineRpcOperation({ method: STOCK_TRACKING_METHODS.LOT_GET, access: 'session',
    policy: INVENTORY_RPC_GATE_PERMISSION, validate: isStockLotIdRequest,
    handle: (context, input) => inventoryTrackingService.getLot(context, input) }),
  defineRpcOperation({ method: STOCK_TRACKING_METHODS.SERIAL_LIST, access: 'session',
    policy: INVENTORY_RPC_GATE_PERMISSION, validate: isSerialNumberListRequest,
    handle: (context, input) => inventoryTrackingService.listSerials(context, input) }),
  defineRpcOperation({ method: STOCK_TRACKING_METHODS.SERIAL_GET, access: 'session',
    policy: INVENTORY_RPC_GATE_PERMISSION, validate: isSerialNumberIdRequest,
    handle: (context, input) => inventoryTrackingService.getSerial(context, input) })
]
export default operations
