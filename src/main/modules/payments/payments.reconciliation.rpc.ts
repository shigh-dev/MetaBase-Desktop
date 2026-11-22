// src\main\modules\payments\payments.reconciliation.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_RECONCILIATION_METHODS, isPaymentCurrencySummaryRequest,
  isPaymentReconciliationPaymentRequest } from
  '../../../shared/contracts/payments/payment-reconciliation'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentReconciliationService } from './payments.reconciliation.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_RECONCILIATION_METHODS.SUMMARY,
    access: 'session', policy: PAYMENTS_RPC_GATE_PERMISSION,
    validate: isPaymentCurrencySummaryRequest,
    handle: (ctx, input) => paymentReconciliationService.summary(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_RECONCILIATION_METHODS.PAYMENT,
    access: 'session', policy: PAYMENTS_RPC_GATE_PERMISSION,
    validate: isPaymentReconciliationPaymentRequest,
    handle: (ctx, input) => paymentReconciliationService.payment(ctx, input) })
]
export default operations
