// src/main/modules/sales/sales.orders.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_ORDER_LIFECYCLE_METHODS, isSalesOrderLifecycleScope,
  isCancelDraftSalesOrderRequest, isConfirmLocalSalesOrderRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesOrderLifecycleService } from './sales.orders.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_ORDER_LIFECYCLE_METHODS.READINESS,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesOrderLifecycleScope,
    handle: (context, input) => salesOrderLifecycleService.readiness(context, input) }),
  defineRpcOperation({ method: SALES_ORDER_LIFECYCLE_METHODS.CONFIRM_LOCAL,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isConfirmLocalSalesOrderRequest,
    handle: (context, input) => salesOrderLifecycleService.confirmLocal(context, input) }),
  defineRpcOperation({ method: SALES_ORDER_LIFECYCLE_METHODS.CANCEL_DRAFT,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isCancelDraftSalesOrderRequest,
    handle: (context, input) => salesOrderLifecycleService.cancelDraft(context, input) })
]
export default operations
