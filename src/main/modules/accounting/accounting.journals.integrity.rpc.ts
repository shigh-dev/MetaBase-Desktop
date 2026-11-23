// src\main\modules\accounting\accounting.journals.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_JOURNAL_INTEGRITY_METHODS, isJournalIntegrityRequest } from
  '../../../shared/contracts/accounting/journal-integrity'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingJournalsIntegrityService } from './accounting.journals.integrity.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_JOURNAL_INTEGRITY_METHODS.INSPECT,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isJournalIntegrityRequest,
    handle: (ctx, input) => accountingJournalsIntegrityService.inspect(ctx, input) })
]
export default operations
