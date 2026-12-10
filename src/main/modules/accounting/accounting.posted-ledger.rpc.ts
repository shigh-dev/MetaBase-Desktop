// src/main/modules/accounting/accounting.posted-ledger.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_POSTED_LEDGER_METHODS, isPostedLedgerListRequest,
  isPostedLedgerGetRequest } from '../../../shared/contracts/accounting/accounting-posted-ledger'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingPostedLedgerService } from './accounting.posted-ledger.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_POSTED_LEDGER_METHODS.LIST,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isPostedLedgerListRequest,
    handle: (ctx,input) => accountingPostedLedgerService.list(ctx,input) }),
  defineRpcOperation({ method: ACCOUNTING_POSTED_LEDGER_METHODS.GET,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isPostedLedgerGetRequest,
    handle: (ctx,input) => accountingPostedLedgerService.get(ctx,input) })
]
export default operations
