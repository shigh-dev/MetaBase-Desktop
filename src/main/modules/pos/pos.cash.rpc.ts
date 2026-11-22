// src\main\modules\pos\pos.cash.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  POS_CASH_METHODS, isPosCashSummaryRequest,
  isPosCashListRequest, isPosCashPostManualRequest
} from '../../../shared/contracts/pos/pos-cash'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { posCashService } from './pos.cash.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: POS_CASH_METHODS.SUMMARY, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashSummaryRequest,
    handle: (context, input) => posCashService.summary(context, input) }),
  defineRpcOperation({ method: POS_CASH_METHODS.LIST, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashListRequest,
    handle: (context, input) => posCashService.list(context, input) }),
  defineRpcOperation({ method: POS_CASH_METHODS.POST_MANUAL, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosCashPostManualRequest,
    handle: (context, input) => posCashService.postManual(context, input) })
]
export default operations
