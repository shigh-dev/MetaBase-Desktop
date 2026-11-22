// src\main\modules\payments\payments.refunds.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_REFUND_METHODS, isPaymentRefundListRequest,
  isPaymentRefundReviewRequest } from '../../../shared/contracts/payments/payment-refunds'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentRefundsService } from './payments.refunds.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_REFUND_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentRefundListRequest,
    handle: (ctx, input) => paymentRefundsService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_REFUND_METHODS.REVIEW, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentRefundReviewRequest,
    handle: (ctx, input) => paymentRefundsService.review(ctx, input) })
]
export default operations
