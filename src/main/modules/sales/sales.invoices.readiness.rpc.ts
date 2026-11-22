// src\main\modules\sales\sales.invoices.readiness.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_INVOICE_READINESS_METHODS, isSalesInvoiceReadinessRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesInvoiceReadinessService } from './sales.invoices.readiness.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_INVOICE_READINESS_METHODS.INSPECT,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesInvoiceReadinessRequest,
    handle: (context, input) => salesInvoiceReadinessService.inspect(context, input) })
]

export default operations
