// src\main\modules\accounting\accounting.accounts.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_ACCOUNT_METHODS, isLedgerAccountListRequest,
  isLedgerAccountGetRequest, isLedgerAccountCreateRequest
} from '../../../shared/contracts/accounting/ledger-accounts'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingAccountsService } from './accounting.accounts.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_ACCOUNT_METHODS.LIST, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isLedgerAccountListRequest,
    handle: (ctx, input) => accountingAccountsService.list(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_ACCOUNT_METHODS.GET, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isLedgerAccountGetRequest,
    handle: (ctx, input) => accountingAccountsService.get(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_ACCOUNT_METHODS.CREATE_DRAFT, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isLedgerAccountCreateRequest,
    handle: (ctx, input) => accountingAccountsService.createDraft(ctx, input) })
]
export default operations
