// src\main\modules\payments\payments.bank.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PAYMENT_BANK_METHODS, isBankAccountListRequest,
  isBankAccountIdRequest, isBankAccountCreateDraftRequest
} from '../../../shared/contracts/payments/bank-accounts'
import { PAYMENTS_RPC_GATE_PERMISSION } from './payments.access'
import { paymentBankService } from './payments.bank.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PAYMENT_BANK_METHODS.LIST, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isBankAccountListRequest,
    handle: (ctx, input) => paymentBankService.list(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_BANK_METHODS.GET, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isBankAccountIdRequest,
    handle: (ctx, input) => paymentBankService.get(ctx, input) }),
  defineRpcOperation({ method: PAYMENT_BANK_METHODS.CREATE_DRAFT, access: 'session',
    policy: PAYMENTS_RPC_GATE_PERMISSION, validate: isBankAccountCreateDraftRequest,
    handle: (ctx, input) => paymentBankService.createDraft(ctx, input) })
]
export default operations
