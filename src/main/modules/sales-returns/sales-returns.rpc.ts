// src\main\modules\sales-returns\sales-returns.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_RETURN_METHODS, isSalesReturnCreateRequest,
  isSalesReturnIdRequest, isSalesReturnListRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURNS_RPC_GATE } from './sales-returns.access'
import { salesReturnsService } from './sales-returns.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_RETURN_METHODS.LIST, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnListRequest,
    handle: (context, input) => salesReturnsService.list(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_METHODS.GET, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnIdRequest,
    handle: (context, input) => salesReturnsService.get(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_METHODS.CREATE, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnCreateRequest,
    handle: (context, input) => salesReturnsService.create(context, input) })
]
export default operations
