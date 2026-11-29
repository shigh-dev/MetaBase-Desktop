// src/main/modules/sales/sales.invoices.draft.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_INVOICE_METHODS, isCreateSalesInvoiceDraftRequest,
  isSalesInvoiceIdRequest, isSalesInvoiceListRequest, isSalesInvoiceSourceRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesInvoicesDraftService } from './sales.invoices.draft.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_INVOICE_METHODS.SOURCES, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesInvoiceSourceRequest,
    handle: (context, input) => salesInvoicesDraftService.sources(context, input) }),
  defineRpcOperation({ method: SALES_INVOICE_METHODS.LIST, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesInvoiceListRequest,
    handle: (context, input) => salesInvoicesDraftService.list(context, input) }),
  defineRpcOperation({ method: SALES_INVOICE_METHODS.GET, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isSalesInvoiceIdRequest,
    handle: (context, input) => salesInvoicesDraftService.get(context, input) }),
  defineRpcOperation({ method: SALES_INVOICE_METHODS.CREATE_DRAFT, access: 'session',
    policy: SALES_RPC_GATE_PERMISSION, validate: isCreateSalesInvoiceDraftRequest,
    handle: (context, input) => salesInvoicesDraftService.createDraft(context, input) })
]

export default operations
