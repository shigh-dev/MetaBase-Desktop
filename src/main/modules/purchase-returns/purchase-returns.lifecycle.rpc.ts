// src\main\modules\purchase-returns\purchase-returns.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_RETURN_LIFECYCLE_METHODS,
  isPurchaseReturnLifecycleRequest } from
  '../../../shared/contracts/purchase-return-lifecycle-requests'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnLifecycleService } from './purchase-returns.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_RETURN_LIFECYCLE_METHODS.TRANSITION,
    access: 'session', policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnLifecycleRequest,
    handle: (context, input) => purchaseReturnLifecycleService.transition(context, input)
  })
]

export default operations
