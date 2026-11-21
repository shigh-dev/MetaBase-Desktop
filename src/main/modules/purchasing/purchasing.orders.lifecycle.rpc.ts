// src\main\modules\purchasing\purchasing.orders.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_ORDER_LIFECYCLE_METHODS,
  isPurchaseOrderTransitionRequest } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchaseOrderLifecycleService } from './purchasing.orders.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_ORDER_LIFECYCLE_METHODS.TRANSITION,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseOrderTransitionRequest,
    handle: (context, request) => purchaseOrderLifecycleService.transition(context, request)
  })
]

export default operations
