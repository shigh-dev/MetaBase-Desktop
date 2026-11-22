// src\main\modules\pos\pos.terminals.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  POS_TERMINAL_METHODS, isPosTerminalListRequest, isPosTerminalIdRequest,
  isPosTerminalCreateRequest, isPosTerminalUpdateRequest,
  isPosTerminalChangeStatusRequest
} from '../../../shared/contracts/pos/pos-terminals'
import { POS_RPC_GATE_PERMISSION } from './pos.access'
import { posTerminalsService } from './pos.terminals.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: POS_TERMINAL_METHODS.LIST, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosTerminalListRequest,
    handle: (context, input) => posTerminalsService.list(context, input) }),
  defineRpcOperation({ method: POS_TERMINAL_METHODS.GET, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosTerminalIdRequest,
    handle: (context, input) => posTerminalsService.get(context, input) }),
  defineRpcOperation({ method: POS_TERMINAL_METHODS.CREATE, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosTerminalCreateRequest,
    handle: (context, input) => posTerminalsService.create(context, input) }),
  defineRpcOperation({ method: POS_TERMINAL_METHODS.UPDATE, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosTerminalUpdateRequest,
    handle: (context, input) => posTerminalsService.update(context, input) }),
  defineRpcOperation({ method: POS_TERMINAL_METHODS.CHANGE_STATUS, access: 'session',
    policy: POS_RPC_GATE_PERMISSION, validate: isPosTerminalChangeStatusRequest,
    handle: (context, input) => posTerminalsService.changeStatus(context, input) })
]
export default operations
