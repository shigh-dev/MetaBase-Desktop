// src\main\modules\payments\payments.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_INTEGRITY_METHODS, isPaymentReconciliationPaymentRequest } from
  '../../../shared/contracts/payments/payment-reconciliation'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentIntegrityService } from './payments.integrity.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_INTEGRITY_METHODS.INSPECT,
    access: 'session', policy: PAYMENTS_RPC_GATE_PERMISSION,
    validate: isPaymentReconciliationPaymentRequest,
    handle: (ctx, input) => paymentIntegrityService.inspect(ctx, input) })
]
export default operations
