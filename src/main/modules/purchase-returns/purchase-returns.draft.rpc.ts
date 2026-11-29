// src/main/modules/purchase-returns/purchase-returns.draft.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PURCHASE_RETURN_DRAFT_METHODS,
  isCreatePurchaseReturnDraftRequest, isReplacePurchaseReturnDraftRequest,
  isPurchaseReturnIdRequest, isPurchaseReturnListRequest,
  isPurchaseReturnSourceListRequest, isPurchaseReturnSourceLinesRequest
} from '../../../shared/contracts/purchase-returns'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION } from './purchase-returns.rpc-policy'
import { purchaseReturnsDraftService } from './purchase-returns.draft.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LIST, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION, validate: isPurchaseReturnSourceListRequest,
    handle: (context, input) => purchaseReturnsDraftService.sourceList(context, input) }),
  defineRpcOperation({ method: PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LINES, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION, validate: isPurchaseReturnSourceLinesRequest,
    handle: (context, input) => purchaseReturnsDraftService.sourceLines(context, input) }),
  defineRpcOperation({
    method: PURCHASE_RETURN_DRAFT_METHODS.LIST, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnListRequest,
    handle: (context, input) => purchaseReturnsDraftService.list(context, input)
  }),
  defineRpcOperation({
    method: PURCHASE_RETURN_DRAFT_METHODS.GET, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isPurchaseReturnIdRequest,
    handle: (context, input) => purchaseReturnsDraftService.get(context, input)
  }),
  defineRpcOperation({
    method: PURCHASE_RETURN_DRAFT_METHODS.CREATE, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isCreatePurchaseReturnDraftRequest,
    handle: (context, input) => purchaseReturnsDraftService.create(context, input)
  }),
  defineRpcOperation({
    method: PURCHASE_RETURN_DRAFT_METHODS.REPLACE_DRAFT, access: 'session',
    policy: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
    validate: isReplacePurchaseReturnDraftRequest,
    handle: (context, input) => purchaseReturnsDraftService.replaceDraft(context, input)
  })
]

export default operations
