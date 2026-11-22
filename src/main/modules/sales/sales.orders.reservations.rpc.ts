// src\main\modules\sales\sales.orders.reservations.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_ORDER_RESERVATION_METHODS, isSalesOrderReservationReadinessRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesOrderReservationService } from './sales.orders.reservations.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_ORDER_RESERVATION_METHODS.READINESS,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesOrderReservationReadinessRequest,
    handle: (context, input) => salesOrderReservationService.readiness(context, input) })
]
export default operations
