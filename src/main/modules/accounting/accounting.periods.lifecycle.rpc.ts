// src\main\modules\accounting\accounting.periods.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_PERIOD_LIFECYCLE_METHODS,
  isAccountingPeriodOpenRequest } from '../../../shared/contracts/accounting/accounting-period-lifecycle'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingPeriodsLifecycleService } from './accounting.periods.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_PERIOD_LIFECYCLE_METHODS.PREVIEW_OPEN,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isAccountingPeriodOpenRequest,
    handle: (ctx, input) => accountingPeriodsLifecycleService.previewOpen(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_PERIOD_LIFECYCLE_METHODS.OPEN_READ_ONLY,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isAccountingPeriodOpenRequest,
    handle: (ctx, input) => accountingPeriodsLifecycleService.openReadOnly(ctx, input) })
]
export default operations
