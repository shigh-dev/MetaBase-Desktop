// src\main\modules\payments\payments.lifecycle.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_LIFECYCLE_METHODS, isPaymentLifecycleReadinessRequest,
  isPaymentCancelDraftRequest } from '../../../shared/contracts/payments/payment-lifecycle'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentLifecycleService } from './payments.lifecycle.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_LIFECYCLE_METHODS.READINESS, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentLifecycleReadinessRequest,
    handle: (ctx, input) => paymentLifecycleService.readiness(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_LIFECYCLE_METHODS.CANCEL_DRAFT, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentCancelDraftRequest,
    handle: (ctx, input) => paymentLifecycleService.cancelDraft(ctx, input) })
]
export default operations
