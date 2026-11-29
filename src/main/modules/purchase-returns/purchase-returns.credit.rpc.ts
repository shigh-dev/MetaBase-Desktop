// src/main/modules/purchase-returns/purchase-returns.credit.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_RETURN_CREDIT_METHODS,
  isPurchaseReturnCreditReadinessRequest, isPostPurchaseReturnCreditRequest } from
  '../../../shared/contracts/purchase-return-credit-readiness'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnCreditService } from './purchase-returns.credit.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_RETURN_CREDIT_METHODS.CHECK, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnCreditReadinessRequest,
    handle: (context, input) => purchaseReturnCreditService.checkReadiness(context, input)
  }),
  defineRpcOperation({ method:PURCHASE_RETURN_CREDIT_METHODS.POST, access:'session',policy:PURCHASE_RETURNS_RPC_GATE_PERMISSION,validate:isPostPurchaseReturnCreditRequest,handle:(context,input)=>purchaseReturnCreditService.post(context,input) })
]

export default operations
