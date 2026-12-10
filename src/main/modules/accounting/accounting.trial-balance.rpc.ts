// src/main/modules/accounting/accounting.trial-balance.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_TRIAL_BALANCE_METHODS, isAccountingTrialBalanceRequest } from
  '../../../shared/contracts/accounting/accounting-trial-balance'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingTrialBalanceService } from './accounting.trial-balance.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_TRIAL_BALANCE_METHODS.READ,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isAccountingTrialBalanceRequest,
    handle: (ctx,input) => accountingTrialBalanceService.read(ctx,input) })
]
export default operations
