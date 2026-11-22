// src\main\modules\sales\sales.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_INTEGRITY_METHODS, isSalesIntegrityRequest } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesIntegrityService } from './sales.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: SALES_INTEGRITY_METHODS.INSPECT_ORDER,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesIntegrityRequest,
    handle: (context, input) => salesIntegrityService.inspectOrder(context, input)
  })
]
export default operations
