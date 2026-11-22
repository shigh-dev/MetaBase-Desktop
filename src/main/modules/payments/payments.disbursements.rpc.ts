// src\main\modules\payments\payments.disbursements.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_DISBURSEMENT_METHODS, isPaymentDisbursementListRequest,
  isPaymentDisbursementIdRequest, isPaymentDisbursementDraftRequest } from
  '../../../shared/contracts/payments/payment-disbursements'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentDisbursementsService } from './payments.disbursements.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_DISBURSEMENT_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentDisbursementListRequest,
    handle: (ctx, input) => paymentDisbursementsService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_DISBURSEMENT_METHODS.GET, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentDisbursementIdRequest,
    handle: (ctx, input) => paymentDisbursementsService.get(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_DISBURSEMENT_METHODS.CREATE_DRAFT, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentDisbursementDraftRequest,
    handle: (ctx, input) => paymentDisbursementsService.createDraft(ctx, input) })
]
export default operations
