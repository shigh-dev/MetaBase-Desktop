// src\main\modules\purchasing\purchasing.invoices.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_INVOICE_METHODS, isPurchaseInvoiceListRequest,
  isPurchaseInvoiceIdRequest, isCreatePurchaseInvoiceFromReceiptRequest } from
  '../../../shared/contracts/purchase-invoices'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchaseInvoicesService } from './purchasing.invoices.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.LIST,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseInvoiceListRequest,
    handle: (context, input) => purchaseInvoicesService.list(context, input) }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.GET,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseInvoiceIdRequest,
    handle: (context, input) => purchaseInvoicesService.get(context, input) }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.CREATE_FROM_RECEIPT,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isCreatePurchaseInvoiceFromReceiptRequest,
    handle: (context, input) => purchaseInvoicesService.createFromReceipt(context, input) })
]

export default operations
