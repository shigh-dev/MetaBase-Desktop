// src\main\modules\purchasing\purchasing.financial.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASING_FINANCIAL_INTEGRITY_METHODS,
  isPurchaseInvoiceIntegrityRequest } from '../../../shared/contracts/purchasing-financial-integrity'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchasingFinancialIntegrityService } from './purchasing.financial.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PURCHASING_FINANCIAL_INTEGRITY_METHODS.CHECK_INVOICE,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseInvoiceIntegrityRequest,
    handle: (context, request) => purchasingFinancialIntegrityService.checkInvoice(context, request)
  })
]

export default operations
