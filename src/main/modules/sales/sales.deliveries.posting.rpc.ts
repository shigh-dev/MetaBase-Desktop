// src\main\modules\sales\sales.deliveries.posting.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_DELIVERY_POSTING_METHODS, isPostSalesDeliveryRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesDeliveryPostingService } from './sales.deliveries.posting.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_DELIVERY_POSTING_METHODS.POST,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isPostSalesDeliveryRequest,
    handle: (context, input) => salesDeliveryPostingService.post(context, input) })
]

export default operations
