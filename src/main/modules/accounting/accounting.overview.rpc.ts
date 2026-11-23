// src\main\modules\accounting\accounting.overview.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_OVERVIEW_METHODS, isAccountingOverviewRequest } from
  '../../../shared/contracts/accounting/accounting-overview'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingOverviewService } from './accounting.overview.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_OVERVIEW_METHODS.SUMMARY,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isAccountingOverviewRequest,
    handle: (ctx, input) => accountingOverviewService.summary(ctx, input) })
]
export default operations
