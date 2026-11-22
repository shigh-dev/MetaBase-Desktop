// src\main\modules\sales\sales.invoices.draft.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { canSeeSensitiveSalesCustomers } from './sales.deliveries.draft.service'
import { verifySalesCustomer, verifySalesScope } from './sales.orders.eligibility'
import { salesInvoiceRecord, salesInvoiceSummary, salesInvoiceSummarySelect } from
  './sales.invoices.data'
import { createSalesInvoiceDraft } from './sales.invoices.draft.workflow'
import { isCreateSalesInvoiceDraftRequest, isSalesInvoiceIdRequest,
  isSalesInvoiceListRequest } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { CreateSalesInvoiceDraftRequest, SalesInvoiceIdRequest,
  SalesInvoiceListRequest, SalesInvoiceListResult, SalesInvoiceRecord } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'

function mapError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const salesInvoicesDraftService = {
  async list(context: RpcContext, input: SalesInvoiceListRequest):
    Promise<SalesInvoiceListResult> {
    if (!isSalesInvoiceListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    await db.$transaction((tx) => verifySalesScope(tx, actor,
      input.legalEntityId, input.branchId))
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.deliveryId ? { deliveryNoteId: input.deliveryId } : {}),
      ...(!sensitiveRead ? { customer: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {}) }
    const [total, rows] = await Promise.all([
      db.salesInvoice.count({ where }),
      db.salesInvoice.findMany({ where, select: salesInvoiceSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(salesInvoiceSummary), page: input.page,
      pageSize: input.pageSize, total,
      totalPages: Math.ceil(total / input.pageSize) }
  },
  async get(context: RpcContext, input: SalesInvoiceIdRequest):
    Promise<SalesInvoiceRecord | null> {
    if (!isSalesInvoiceIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const row = await tx.salesInvoice.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.invoiceId
      }, include: { lines: true, currencyTotals: true } })
      if (!row) return null
      if (!row.customerPartyId) throw new RpcFault('CONFLICT')
      await verifySalesCustomer(tx, actor, row.customerPartyId, sensitiveRead)
      return salesInvoiceRecord(row)
    })
  },
  async createDraft(context: RpcContext, input: CreateSalesInvoiceDraftRequest):
    Promise<SalesInvoiceRecord> {
    if (!isCreateSalesInvoiceDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createSalesInvoiceDraft(tx, actor,
        input, sensitiveRead), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) { return mapError(error) }
  }
}
