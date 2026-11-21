// src\main\modules\purchasing\purchasing.financial.integrity.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  './purchasing.permission-definitions'
import { isPurchaseInvoiceIntegrityRequest } from
  '../../../shared/contracts/purchasing-financial-integrity'
import type { PurchaseInvoiceIntegrityRequest,
  PurchaseInvoiceIntegrityResult } from '../../../shared/contracts/purchasing-financial-integrity'
import { mayViewSensitiveInvoiceSupplier, mapPurchaseInvoiceFailure } from
  './purchasing.invoices.service'
import { inspectPurchaseInvoiceIntegrity } from './purchasing.invoices.integrity'

export const purchasingFinancialIntegrityService = {
  async checkInvoice(context: RpcContext,
    request: PurchaseInvoiceIntegrityRequest): Promise<PurchaseInvoiceIntegrityResult> {
    if (!isPurchaseInvoiceIntegrityRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INTEGRITY_VIEW, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const invoice = await tx.purchaseInvoice.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
          branchId: request.branchId, id: request.invoiceId,
          ...(!sensitiveRead ? { supplier: { is: {
            isSensitive: false, privacyLevel: 'TENANT' as const
          } } } : {})
        }, include: { lines: true } })
        if (!invoice) throw new RpcFault('INVALID_REQUEST')
        return inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  }
}
