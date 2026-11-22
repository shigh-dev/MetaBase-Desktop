// src\main\modules\purchase-returns\purchase-returns.lines.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_RETURN_LINE_READINESS_METHODS,
  isPurchaseReturnLineReadinessRequest } from
  '../../../shared/contracts/purchase-return-line-readiness'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnLinesService } from './purchase-returns.lines.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_RETURN_LINE_READINESS_METHODS.CHECK,
    access: 'session', policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnLineReadinessRequest,
    handle: (context, input) => purchaseReturnLinesService.checkReadiness(context, input)
  })
]

export default operations
