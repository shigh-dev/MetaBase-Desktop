// src/main/modules/sales/sales.deliveries.draft.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_DELIVERY_METHODS, isCreateSalesDeliveryDraftRequest,
  isSalesDeliveryIdRequest, isSalesDeliveryListRequest, isSalesDeliverySourceRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesDeliveriesDraftService } from './sales.deliveries.draft.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({method: SALES_DELIVERY_METHODS.SOURCES, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesDeliverySourceRequest,
    handle: (context, input) => salesDeliveriesDraftService.sources(context, input)}),
  defineRpcOperation({ method: SALES_DELIVERY_METHODS.LIST, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesDeliveryListRequest,
    handle: (context, input) => salesDeliveriesDraftService.list(context, input) }),
  defineRpcOperation({ method: SALES_DELIVERY_METHODS.GET, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesDeliveryIdRequest,
    handle: (context, input) => salesDeliveriesDraftService.get(context, input) }),
  defineRpcOperation({ method: SALES_DELIVERY_METHODS.CREATE_DRAFT, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isCreateSalesDeliveryDraftRequest,
    handle: (context, input) => salesDeliveriesDraftService.createDraft(context, input) })
]

export default operations
