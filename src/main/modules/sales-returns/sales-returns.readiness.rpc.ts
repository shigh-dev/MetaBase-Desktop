// src\main\modules\sales-returns\sales-returns.readiness.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_RETURNS_RPC_GATE } from './sales-returns.access'
import { SALES_RETURN_READINESS_METHODS, isSalesReturnReadinessRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import { salesReturnReadinessService } from './sales-returns.readiness.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_RETURN_READINESS_METHODS.INSPECT,
    access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnReadinessRequest,
    handle: (context, input) => salesReturnReadinessService.inspect(context, input) })
]
export default operations
