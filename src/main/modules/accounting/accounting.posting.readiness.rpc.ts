// src\main\modules\accounting\accounting.posting.readiness.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_POSTING_METHODS,
  isJournalPostingPreviewRequest } from '../../../shared/contracts/accounting/journal-posting-readiness'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingPostingReadinessService } from './accounting.posting.readiness.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_POSTING_METHODS.PREVIEW_MANUAL,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isJournalPostingPreviewRequest,
    handle: (ctx, input) => accountingPostingReadinessService.previewManual(ctx, input) })
]
export default operations
