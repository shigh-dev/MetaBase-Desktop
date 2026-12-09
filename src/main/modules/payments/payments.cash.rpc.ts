// src\main\modules\payments\payments.cash.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_CASH_METHODS, isPaymentCashExposureRequest } from
  '../../../shared/contracts/payments/cash-reconciliation'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentCashService } from './payments.cash.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_CASH_METHODS.NON_POS_EXPOSURE,
    access: 'session', policy: PAYMENTS_RPC_GATE_PERMISSION,
    validate: isPaymentCashExposureRequest,
    handle: (ctx, input) => paymentCashService.nonPosExposure(ctx, input) })
]
export default operations
