// src\main\modules\accounting\accounting.periods.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_PERIOD_METHODS, isAccountingPeriodListRequest,
  isAccountingPeriodGetRequest, isAccountingPeriodPlanRequest
} from '../../../shared/contracts/accounting/accounting-periods'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingPeriodsService } from './accounting.periods.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_PERIOD_METHODS.LIST, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isAccountingPeriodListRequest,
    handle: (ctx, input) => accountingPeriodsService.list(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_PERIOD_METHODS.GET, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isAccountingPeriodGetRequest,
    handle: (ctx, input) => accountingPeriodsService.get(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_PERIOD_METHODS.PLAN, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isAccountingPeriodPlanRequest,
    handle: (ctx, input) => accountingPeriodsService.plan(ctx, input) })
]
export default operations
