// src\main\modules\accounting\accounting.sources.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_SOURCE_METHODS, isAccountingSourceReadinessRequest } from
  '../../../shared/contracts/accounting/accounting-source-readiness'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingSourcesService } from './accounting.sources.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_SOURCE_METHODS.INSPECT,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isAccountingSourceReadinessRequest,
    handle: (ctx, input) => accountingSourcesService.inspect(ctx, input) })
]
export default operations
