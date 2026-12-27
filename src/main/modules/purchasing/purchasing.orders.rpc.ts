
// src/main/modules/purchasing/purchasing.orders.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PURCHASE_ORDER_METHODS,
  isPurchaseOrderListRequest,
  isPurchaseOrderIdRequest,
  isCreatePurchaseOrderRequest,
  isReplaceDraftPurchaseOrderRequest
} from '../../../shared/contracts/purchase-orders'
import {
  isPurchaseResourceRequest,
  isPurchaseUnitsRequest, isPurchaseLineQuoteRequest
} from '../../../shared/contracts/purchase-order-options'
import {
  PURCHASING_RPC_GATE_PERMISSION
} from './purchasing.rpc-policy'
import {
  purchaseOrdersService
} from './purchasing.orders.service'
import {
  purchaseOrderOptionsService
} from './purchasing.orders.options'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({method:PURCHASE_ORDER_METHODS.QUOTE,access:'session',policy:PURCHASING_RPC_GATE_PERMISSION,
    validate:isPurchaseLineQuoteRequest,handle:(context,input)=>purchaseOrderOptionsService.quote(context,input)}),
  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.OPTIONS,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseResourceRequest,
    handle: (context, input) =>
      purchaseOrderOptionsService.list(context, input)
  }),

  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.UNITS,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseUnitsRequest,
    handle: (context, input) =>
      purchaseOrderOptionsService.units(context, input)
  }),

  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.LIST,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseOrderListRequest,
    handle: (context, input) =>
      purchaseOrdersService.list(context, input)
  }),

  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.GET,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseOrderIdRequest,
    handle: (context, input) =>
      purchaseOrdersService.get(context, input)
  }),

  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.CREATE,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isCreatePurchaseOrderRequest,
    handle: (context, input) =>
      purchaseOrdersService.create(context, input)
  }),

  defineRpcOperation({
    method: PURCHASE_ORDER_METHODS.REPLACE_DRAFT,
    access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isReplaceDraftPurchaseOrderRequest,
    handle: (context, input) =>
      purchaseOrdersService.replaceDraft(context, input)
  })
]

export default operations
