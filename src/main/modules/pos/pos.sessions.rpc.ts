// src\main\modules\pos\pos.sessions.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  POS_SESSION_METHODS, isPosSessionListRequest, isPosSessionIdRequest,
  isPosSessionOpenRequest, isPosSessionTransitionRequest
} from '../../../shared/contracts/pos/pos-sessions'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { posSessionsService } from './pos.sessions.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: POS_SESSION_METHODS.LIST, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosSessionListRequest,
    handle: (context, input) => posSessionsService.list(context, input) }),
  defineRpcOperation({ method: POS_SESSION_METHODS.GET, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosSessionIdRequest,
    handle: (context, input) => posSessionsService.get(context, input) }),
  defineRpcOperation({ method: POS_SESSION_METHODS.OPEN, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosSessionOpenRequest,
    handle: (context, input) => posSessionsService.open(context, input) }),
  defineRpcOperation({ method: POS_SESSION_METHODS.SUSPEND, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosSessionTransitionRequest,
    handle: (context, input) => posSessionsService.suspend(context, input) }),
  defineRpcOperation({ method: POS_SESSION_METHODS.RESUME, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosSessionTransitionRequest,
    handle: (context, input) => posSessionsService.resume(context, input) })
]
export default operations
