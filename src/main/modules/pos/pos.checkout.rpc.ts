// src\main\modules\pos\pos.checkout.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { POS_CHECKOUT_METHODS, isPosCheckoutPreviewRequest,
  isPosCheckoutCreateRequest, isPosCheckoutListRequest } from
  '../../../shared/contracts/pos/pos-checkout'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { posCheckoutService } from './pos.checkout.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: POS_CHECKOUT_METHODS.PREVIEW, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCheckoutPreviewRequest,
    handle: (context, input) => posCheckoutService.preview(context, input) }),
  defineRpcOperation({ method: POS_CHECKOUT_METHODS.CREATE_DRAFT, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCheckoutCreateRequest,
    handle: (context, input) => posCheckoutService.createDraft(context, input) }),
  defineRpcOperation({ method: POS_CHECKOUT_METHODS.LIST, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCheckoutListRequest,
    handle: (context, input) => posCheckoutService.list(context, input) })
]
export default operations
