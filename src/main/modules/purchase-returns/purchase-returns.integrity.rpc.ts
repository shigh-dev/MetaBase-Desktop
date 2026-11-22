// src\main\modules\purchase-returns\purchase-returns.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_RETURN_INTEGRITY_METHODS, isPurchaseReturnIntegrityRequest } from
  '../../../shared/contracts/purchase-return-integrity'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnIntegrityService } from './purchase-returns.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASE_RETURN_INTEGRITY_METHODS.CHECK, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnIntegrityRequest,
    handle: (context, request) => purchaseReturnIntegrityService.check(context, request)
  })
]

export default operations
