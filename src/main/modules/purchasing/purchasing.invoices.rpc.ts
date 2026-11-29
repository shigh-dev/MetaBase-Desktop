// src/main/modules/purchasing/purchasing.invoices.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_INVOICE_METHODS, isPurchaseInvoiceListRequest,
  isPurchaseInvoiceIdRequest, isCreatePurchaseInvoiceFromReceiptRequest, isConfirmLocalPurchaseInvoiceRequest, isPostPurchaseInvoiceRequest, isPurchaseAccountingSetupRequest } from
  '../../../shared/contracts/purchase-invoices'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchaseInvoicesService, mayViewSensitiveInvoiceSupplier, mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseInvoiceFromReceiptRequest } from '../../../shared/contracts/purchase-invoices'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import { verifyPostedReceiptForInvoice } from './purchasing.invoices.eligibility'
import { pricePurchaseInvoice } from './purchasing.invoices.workflow'

import { setupPurchaseAccounting } from './purchasing.invoices.accounting-setup'

async function pricingPreview(context: RpcContext, request: CreatePurchaseInvoiceFromReceiptRequest) {
    if (!isCreatePurchaseInvoiceFromReceiptRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_MANAGE, request.legalEntityId, request.branchId)
    const sensitive = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const source = await verifyPostedReceiptForInvoice(tx, actor, request, sensitive)
        return (await pricePurchaseInvoice(tx, actor, request, source, new Date())).preview
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  }

import { PURCHASE_SETTLEMENT_METHODS, isPurchaseSettlementRequest, isPurchaseSettlementSetupRequest, isPurchaseCashFundingPreviewRequest, isPurchaseCashFundingRequest } from '../../../shared/contracts/purchase-settlement'
import { purchaseSettlementService } from './purchasing.settlement.service'
import { setupPurchaseSettlement } from './purchasing.settlement.setup'

import { purchaseCashFundingService } from './purchasing.cash-funding.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PURCHASE_SETTLEMENT_METHODS.FUND_PREVIEW, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseCashFundingPreviewRequest, handle: (context,input)=>purchaseCashFundingService.preview(context,input) }),
  defineRpcOperation({ method: PURCHASE_SETTLEMENT_METHODS.FUND_POST, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseCashFundingRequest, handle: (context,input)=>purchaseCashFundingService.post(context,input) }),
  defineRpcOperation({ method: PURCHASE_SETTLEMENT_METHODS.SETUP, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseSettlementSetupRequest, handle: setupPurchaseSettlement }),
  defineRpcOperation({ method: PURCHASE_SETTLEMENT_METHODS.GET, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseInvoiceIdRequest, handle: (context, input) => purchaseSettlementService.get(context, input) }),
  defineRpcOperation({ method: PURCHASE_SETTLEMENT_METHODS.POST, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseSettlementRequest, handle: (context, input) => purchaseSettlementService.post(context, input) }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.PRICING_PREVIEW,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isCreatePurchaseInvoiceFromReceiptRequest,
    handle: (context, input) => pricingPreview(context, input) }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.ACCOUNTING_SETUP,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPurchaseAccountingSetupRequest, handle: setupPurchaseAccounting }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.POST,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPostPurchaseInvoiceRequest,
    handle: (context, input) => purchaseInvoicesService.post(context, input) }),
  defineRpcOperation({ method: PURCHASE_INVOICE_METHODS.CONFIRM_LOCAL,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isConfirmLocalPurchaseInvoiceRequest,
    handle: (context, input) => purchaseInvoicesService.confirmLocal(context, input) }),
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
