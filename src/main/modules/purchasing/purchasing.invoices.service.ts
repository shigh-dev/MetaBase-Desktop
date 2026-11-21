// src\main\modules\purchasing\purchasing.invoices.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  './purchasing.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { isPurchaseInvoiceListRequest, isPurchaseInvoiceIdRequest,
  isCreatePurchaseInvoiceFromReceiptRequest } from '../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceListRequest, PurchaseInvoiceIdRequest,
  CreatePurchaseInvoiceFromReceiptRequest, PurchaseInvoiceListResult,
  PurchaseInvoiceRecord } from '../../../shared/contracts/purchase-invoices'
import { purchaseInvoiceSummarySelect, purchaseInvoiceSummary,
  purchaseInvoiceRecord } from './purchasing.invoices.data'
import { createPurchaseInvoiceFromPostedReceipt } from './purchasing.invoices.workflow'

export async function mayViewSensitiveInvoiceSupplier(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export function mapPurchaseInvoiceFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const purchaseInvoicesService = {
  async list(context: RpcContext, request: PurchaseInvoiceListRequest): Promise<PurchaseInvoiceListResult> {
    if (!isPurchaseInvoiceListRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_VIEW, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId,
      ...(request.supplierPartyId ? { supplierPartyId: request.supplierPartyId } : {}),
      ...(request.status ? { status: request.status } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        isSensitive: false, privacyLevel: 'TENANT' as const
      } } } : {})
    }
    const [total, rows] = await Promise.all([
      db.purchaseInvoice.count({ where }),
      db.purchaseInvoice.findMany({ where, select: purchaseInvoiceSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize })
    ])
    return { items: rows.map(purchaseInvoiceSummary), page: request.page,
      pageSize: request.pageSize, total,
      totalPages: Math.ceil(total / request.pageSize) }
  },

  async get(context: RpcContext,
    request: PurchaseInvoiceIdRequest): Promise<PurchaseInvoiceRecord | null> {
    if (!isPurchaseInvoiceIdRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_VIEW, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    const row = await db.purchaseInvoice.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, id: request.invoiceId,
      ...(!sensitiveRead ? { supplier: { is: {
        isSensitive: false, privacyLevel: 'TENANT' as const
      } } } : {})
    }, include: { lines: true } })
    return row ? purchaseInvoiceRecord(row) : null
  },

  async createFromReceipt(context: RpcContext,
    request: CreatePurchaseInvoiceFromReceiptRequest): Promise<PurchaseInvoiceRecord> {
    if (!isCreatePurchaseInvoiceFromReceiptRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_MANAGE, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createPurchaseInvoiceFromPostedReceipt(
        tx, actor, request, sensitiveRead
      ), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  }
}
