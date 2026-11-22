// src\main\modules\sales\sales.deliveries.draft.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { isCreateSalesDeliveryDraftRequest, isSalesDeliveryIdRequest,
  isSalesDeliveryListRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { CreateSalesDeliveryDraftRequest, SalesDeliveryIdRequest,
  SalesDeliveryListRequest, SalesDeliveryListResult, SalesDeliveryRecord } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesDeliveryRecord, salesDeliverySummary,
  salesDeliverySummarySelect } from './sales.deliveries.data'
import { verifySalesCustomer, verifySalesScope } from './sales.orders.eligibility'
import { createSalesDeliveryDraft } from './sales.deliveries.draft.workflow'

export async function canSeeSensitiveSalesCustomers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function failMapped(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const salesDeliveriesDraftService = {
  async list(context: RpcContext, input: SalesDeliveryListRequest):
    Promise<SalesDeliveryListResult> {
    if (!isSalesDeliveryListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.DELIVERIES_VIEW,
      input.legalEntityId, input.branchId)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    await db.$transaction((tx) => verifySalesScope(tx, actor,
      input.legalEntityId, input.branchId))
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, ...(input.orderId ? { salesOrderId: input.orderId } : {}),
      ...(!sensitive ? { customer: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {}) }
    const [total, rows] = await Promise.all([
      db.deliveryNote.count({ where }),
      db.deliveryNote.findMany({ where, select: salesDeliverySummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(salesDeliverySummary), page: input.page,
      pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) }
  },
  async get(context: RpcContext, input: SalesDeliveryIdRequest):
    Promise<SalesDeliveryRecord | null> {
    if (!isSalesDeliveryIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.DELIVERIES_VIEW,
      input.legalEntityId, input.branchId)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const note = await tx.deliveryNote.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.deliveryId
      }, include: { lines: true } })
      if (!note) return null
      await verifySalesCustomer(tx, actor, note.customerPartyId, sensitive)
      return salesDeliveryRecord(note)
    })
  },
  async createDraft(context: RpcContext, input: CreateSalesDeliveryDraftRequest):
    Promise<SalesDeliveryRecord> {
    if (!isCreateSalesDeliveryDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.DELIVERIES_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createSalesDeliveryDraft(tx, actor, input, sensitive),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return failMapped(error) }
  }
}
