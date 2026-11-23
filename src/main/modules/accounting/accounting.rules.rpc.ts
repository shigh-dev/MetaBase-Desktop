// src\main\modules\accounting\accounting.rules.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_RULE_METHODS, isPostingRuleListRequest,
  isPostingRuleGetRequest, isPostingRuleCreateDraftRequest } from
  '../../../shared/contracts/accounting/posting-rules'
import { ACCOUNTING_RPC_GATE_PERMISSION } from './accounting.access'
import { accountingRulesService } from './accounting.rules.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: ACCOUNTING_RULE_METHODS.LIST_DRAFTS,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isPostingRuleListRequest,
    handle: (ctx, input) => accountingRulesService.listDrafts(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_RULE_METHODS.GET_DRAFT,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isPostingRuleGetRequest,
    handle: (ctx, input) => accountingRulesService.getDraft(ctx, input) }),
  defineRpcOperation({ method: ACCOUNTING_RULE_METHODS.CREATE_DRAFT,
    access: 'session', policy: ACCOUNTING_RPC_GATE_PERMISSION,
    validate: isPostingRuleCreateDraftRequest,
    handle: (ctx, input) => accountingRulesService.createDraft(ctx, input) })
]
export default operations
