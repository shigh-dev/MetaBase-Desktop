// src\main\modules\accounting\accounting.accounts.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS,
  isLedgerAccountTransitionRequest } from '../../../shared/contracts/accounting/ledger-account-lifecycle'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingAccountsLifecycleService } from './accounting.accounts.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.ACTIVATE, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isLedgerAccountTransitionRequest,
    handle: (ctx, input) => accountingAccountsLifecycleService.activate(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.DEACTIVATE, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isLedgerAccountTransitionRequest,
    handle: (ctx, input) => accountingAccountsLifecycleService.deactivate(ctx, input) })
]
export default operations
