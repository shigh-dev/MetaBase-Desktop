// src\main\modules\payments\payments.allocations.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_ALLOCATION_METHODS, isPaymentAllocationListRequest,
  isPaymentAllocationPreviewRequest, isPaymentAllocationDraftRequest } from
  '../../../shared/contracts/payments/payment-allocations'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentAllocationsService } from './payments.allocations.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_ALLOCATION_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentAllocationListRequest,
    handle: (ctx, input) => paymentAllocationsService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_ALLOCATION_METHODS.PREVIEW, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentAllocationPreviewRequest,
    handle: (ctx, input) => paymentAllocationsService.preview(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_ALLOCATION_METHODS.CREATE_DRAFT, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentAllocationDraftRequest,
    handle: (ctx, input) => paymentAllocationsService.createDraft(ctx, input) })
]
export default operations
