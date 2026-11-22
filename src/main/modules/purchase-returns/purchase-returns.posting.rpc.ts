// src\main\modules\purchase-returns\purchase-returns.posting.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_RETURN_POSTING_METHODS, isPostPurchaseReturnRequest } from
  '../../../shared/contracts/purchase-return-posting'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnPostingService } from './purchase-returns.posting.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_RETURN_POSTING_METHODS.POST, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPostPurchaseReturnRequest,
    handle: (context, input) => purchaseReturnPostingService.post(context, input)
  })
]

export default operations
