import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_RESERVATION_METHODS, isStockReservationListRequest,
  isStockReservationIdRequest, isStockAllocationListRequest } from '../../../shared/contracts/stock-reservations'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryReservationsService } from './inventory.reservations.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: STOCK_RESERVATION_METHODS.LIST,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockReservationListRequest,
    handle: (context, input) => inventoryReservationsService.list(context, input) }),
  defineRpcOperation({ method: STOCK_RESERVATION_METHODS.GET,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockReservationIdRequest,
    handle: (context, input) => inventoryReservationsService.get(context, input) }),
  defineRpcOperation({ method: STOCK_RESERVATION_METHODS.ALLOCATION_LIST,
    access: 'session', policy: INVENTORY_RPC_GATE_PERMISSION,
    validate: isStockAllocationListRequest,
    handle: (context, input) => inventoryReservationsService.listAllocations(context, input) })
]
export default operations
