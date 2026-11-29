// src/main/modules/sales-returns/sales-returns.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_RETURN_METHODS, isSalesReturnCreateRequest,
  isSalesReturnIdRequest, isSalesReturnListRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURNS_RPC_GATE } from './sales-returns.access'
import { salesReturnsService } from './sales-returns.service'

import { SALES_RETURN_SOURCE_METHODS, isSalesReturnSourceQuery, isSalesReturnSourceId } from '../../../shared/contracts/sales/sales-returns/sales-return-sources'
import { SALES_RETURN_CREDIT_METHODS, isSalesReturnCreditScope } from '../../../shared/contracts/sales/sales-returns/sales-return-credit'
import { salesReturnSourcesService } from './sales-returns.sources'
import { salesReturnCreditPlanService } from './sales-returns.credit-plan'

import { SALES_RETURN_POSTING_METHODS, isSalesReturnPostingRequest } from '../../../shared/contracts/sales/sales-returns/sales-return-posting'
import { salesReturnPostingService } from './sales-returns.posting'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_RETURN_METHODS.LIST, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnListRequest,
    handle: (context, input) => salesReturnsService.list(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_METHODS.GET, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnIdRequest,
    handle: (context, input) => salesReturnsService.get(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_METHODS.CREATE, access: 'session',
    policy: SALES_RETURNS_RPC_GATE, validate: isSalesReturnCreateRequest,
    handle: (context, input) => salesReturnsService.create(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_SOURCE_METHODS.LIST, access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnSourceQuery, handle: (context, input) => salesReturnSourcesService.list(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_SOURCE_METHODS.GET, access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnSourceId, handle: (context, input) => salesReturnSourcesService.get(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_CREDIT_METHODS.PREVIEW, access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnCreditScope, handle: (context, input) => salesReturnCreditPlanService.preview(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_POSTING_METHODS.PREVIEW, access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnCreditScope, handle: (context, input) => salesReturnPostingService.preview(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_POSTING_METHODS.POST, access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnPostingRequest, handle: (context, input) => salesReturnPostingService.post(context, input) })
]
export default operations
