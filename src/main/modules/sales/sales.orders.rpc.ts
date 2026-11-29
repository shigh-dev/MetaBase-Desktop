// src/main/modules/sales/sales.orders.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  SALES_ORDER_METHODS,
  isSalesOrderListRequest, isSalesOrderIdRequest,
  isCreateSalesOrderRequest, isReplaceDraftSalesOrderRequest
} from '../../../shared/contracts/sales/sales-orders'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesOrdersService } from './sales.orders.service'
import { isSalesResourceRequest, isSalesUnitsRequest, isSalesLineQuoteRequest } from '../../../shared/contracts/sales/sales-order-options'
import { salesOrderOptionsService } from './sales.orders.options'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: SALES_ORDER_METHODS.QUOTE, access:'session', policy:SALES_RPC_GATE_PERMISSION,
    validate:isSalesLineQuoteRequest, handle:(context,input)=>salesOrderOptionsService.quote(context,input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.OPTIONS, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesResourceRequest, handle: (context, input) => salesOrderOptionsService.list(context,input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.UNITS, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesUnitsRequest, handle: (context, input) => salesOrderOptionsService.units(context,input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.LIST, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesOrderListRequest,
    handle: (context, input) => salesOrdersService.list(context, input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.GET, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesOrderIdRequest,
    handle: (context, input) => salesOrdersService.get(context, input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.CREATE, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION,
    validate: isCreateSalesOrderRequest,
    handle: (context, input) => salesOrdersService.create(context, input)
  }),
  defineRpcOperation({
    method: SALES_ORDER_METHODS.REPLACE_DRAFT, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION,
    validate: isReplaceDraftSalesOrderRequest,
    handle: (context, input) => salesOrdersService.replaceDraft(context, input)
  })
]

export default operations
