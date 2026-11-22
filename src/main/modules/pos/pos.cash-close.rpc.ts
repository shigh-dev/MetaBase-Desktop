// src\main\modules\pos\pos.cash-close.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  POS_CASH_CLOSE_METHODS, isPosCashClosePreviewRequest,
  isPosCashCountRequest, isPosCashFinalizeRequest
} from '../../../shared/contracts/pos/pos-cash-close'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { posCashCloseService } from './pos.cash-close.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: POS_CASH_CLOSE_METHODS.PREVIEW, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashClosePreviewRequest,
    handle: (context, input) => posCashCloseService.preview(context, input) }),
  defineRpcOperation({ method: POS_CASH_CLOSE_METHODS.COUNT, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashCountRequest,
    handle: (context, input) => posCashCloseService.count(context, input) }),
  defineRpcOperation({ method: POS_CASH_CLOSE_METHODS.FINALIZE, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashFinalizeRequest,
    handle: (context, input) => posCashCloseService.finalize(context, input) })
]
export default operations
