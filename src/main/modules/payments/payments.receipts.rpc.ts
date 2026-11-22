// src\main\modules\payments\payments.receipts.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_RECEIPT_METHODS, isPaymentReceiptListRequest,
  isPaymentReceiptIdRequest, isPaymentReceiptDraftRequest
} from '../../../shared/contracts/payments/payment-receipts'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentReceiptsService } from './payments.receipts.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_RECEIPT_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentReceiptListRequest,
    handle: (ctx, input) => paymentReceiptsService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_RECEIPT_METHODS.GET, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentReceiptIdRequest,
    handle: (ctx, input) => paymentReceiptsService.get(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_RECEIPT_METHODS.CREATE_DRAFT, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isPaymentReceiptDraftRequest,
    handle: (ctx, input) => paymentReceiptsService.createDraft(ctx, input) })
]
export default operations
