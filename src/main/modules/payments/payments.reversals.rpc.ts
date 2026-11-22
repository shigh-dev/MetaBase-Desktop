// src\main\modules\payments\payments.reversals.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_REVERSAL_METHODS, isPaymentReversalReviewRequest } from
  '../../../shared/contracts/payments/payment-reversals'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentReversalsService } from './payments.reversals.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_REVERSAL_METHODS.REVIEW,
    access: 'session', policy: PAYMENTS_RPC_GATE_PERMISSION,
    validate: isPaymentReversalReviewRequest,
    handle: (ctx, input) => paymentReversalsService.review(ctx, input) })
]
export default operations
