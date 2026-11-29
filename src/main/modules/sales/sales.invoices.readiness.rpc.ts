// src/main/modules/sales/sales.invoices.readiness.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_INVOICE_READINESS_METHODS, isSalesInvoiceReadinessRequest, isApproveLocalSalesInvoiceRequest, isPostSalesInvoiceRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { SALES_RPC_GATE_PERMISSION } from './sales.rpc-policy'
import { salesInvoiceReadinessService } from './sales.invoices.readiness.service'

import { SALES_ACCOUNTING_SETUP_METHODS, isSalesAccountingSetupScope, isApplySalesAccountingSetupRequest } from '../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import { SALES_SETTLEMENT_METHODS, isSalesSettlementScope, isSalesSettlementRequest } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { SALES_SETTLEMENT_SETUP_METHODS, isSalesSettlementSetupApply } from '../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import { SALES_DIRECT_METHODS, isDirectSaleRequest } from '../../../shared/contracts/sales/sales-direct'
import { SALES_REGISTER_METHODS, isSalesRegisterQuery } from '../../../shared/contracts/sales/sales-register'
import { salesAccountingSetupService } from './sales.invoices.accounting-setup'
import { salesSettlementService } from './sales.settlement.service'
import { setupSalesReceipt } from './sales.settlement.setup'
import { salesDirectService } from './sales.direct.service'
import { salesRegisterService } from './sales.register.service'

import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_INVOICE_READINESS_METHODS.INSPECT,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesInvoiceReadinessRequest,
    handle: (context, input) => salesInvoiceReadinessService.inspect(context, input) }),
  defineRpcOperation({ method: SALES_INVOICE_READINESS_METHODS.APPROVE_LOCAL,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION, validate: isApproveLocalSalesInvoiceRequest,
    handle: (context, input) => salesInvoiceReadinessService.approveLocal(context, input) }),
  defineRpcOperation({ method: SALES_INVOICE_READINESS_METHODS.POST,
    access: 'session', policy: SALES_RPC_GATE_PERMISSION, validate: isPostSalesInvoiceRequest,
    handle: (context, input) => salesInvoiceReadinessService.post(context, input) }),
  defineRpcOperation({ method: SALES_ACCOUNTING_SETUP_METHODS.PREVIEW, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesAccountingSetupScope, handle: (context, input) => salesAccountingSetupService.preview(context, input) }),
  defineRpcOperation({ method: SALES_ACCOUNTING_SETUP_METHODS.APPLY, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isApplySalesAccountingSetupRequest, handle: (context, input) => salesAccountingSetupService.apply(context, input) }),
  defineRpcOperation({ method: SALES_SETTLEMENT_METHODS.GET, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesSettlementScope, handle: (context, input) => salesSettlementService.get(context, input, readVerifiedSalesReturnCredits) }),
  defineRpcOperation({ method: SALES_SETTLEMENT_METHODS.POST, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesSettlementRequest, handle: (context, input) => salesSettlementService.post(context, input, readVerifiedSalesReturnCredits) }),
  defineRpcOperation({ method: SALES_SETTLEMENT_SETUP_METHODS.PREVIEW, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesSettlementScope, handle: (context, input) => setupSalesReceipt(context, input) }),
  defineRpcOperation({ method: SALES_SETTLEMENT_SETUP_METHODS.APPLY, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesSettlementSetupApply, handle: (context, input) => setupSalesReceipt(context, input) }),
  defineRpcOperation({ method: SALES_DIRECT_METHODS.EXECUTE, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isDirectSaleRequest, handle: (context, input) => salesDirectService.execute(context, input) }),
  defineRpcOperation({ method: SALES_REGISTER_METHODS.LIST, access: 'session', policy: SALES_RPC_GATE_PERMISSION,
    validate: isSalesRegisterQuery, handle: (context, input) => salesRegisterService.list(context, input) })
]

export default operations
