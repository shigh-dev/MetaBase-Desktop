// src\main\modules\accounting\accounting.journals.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_JOURNAL_METHODS, isJournalListRequest, isJournalGetRequest,
  isJournalCreateDraftRequest } from '../../../shared/contracts/accounting/journal-drafts'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingJournalsService } from './accounting.journals.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_JOURNAL_METHODS.LIST, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isJournalListRequest,
    handle: (ctx, input) => accountingJournalsService.list(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_JOURNAL_METHODS.GET, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isJournalGetRequest,
    handle: (ctx, input) => accountingJournalsService.get(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_JOURNAL_METHODS.CREATE_DRAFT, access: 'session',
    policy: ACCOUNTING_RPC_GATE_PERMISSION, validate: isJournalCreateDraftRequest,
    handle: (ctx, input) => accountingJournalsService.createDraft(ctx, input) })
]
export default operations
