// src\main\modules\payments\payments.methods.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_METHOD_METHODS, isPaymentMethodListRequest,
  isPaymentMethodIdRequest, isPaymentMethodCreateRequest,
  isPaymentMethodStatusRequest } from '../../../shared/contracts/payments/payment-methods'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentMethodsService } from './payments.methods.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_METHOD_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentMethodListRequest,
    handle: (ctx, input) => paymentMethodsService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_METHOD_METHODS.GET, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentMethodIdRequest,
    handle: (ctx, input) => paymentMethodsService.get(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_METHOD_METHODS.CREATE, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentMethodCreateRequest,
    handle: (ctx, input) => paymentMethodsService.create(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_METHOD_METHODS.STATUS, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentMethodStatusRequest,
    handle: (ctx, input) => paymentMethodsService.status(ctx, input) })
]
export default operations
