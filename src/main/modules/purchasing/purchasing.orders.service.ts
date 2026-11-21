// Repo: src/main/modules/purchasing/purchasing.orders.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  PurchaseOrderIdRequest, PurchaseOrderListRequest,
  PurchaseOrderListResult, CreatePurchaseOrderRequest,
  ReplaceDraftPurchaseOrderRequest, PurchaseOrderRecord
} from '../../../shared/contracts/purchase-orders'
import {
  isPurchaseOrderIdRequest, isPurchaseOrderListRequest,
  isCreatePurchaseOrderRequest, isReplaceDraftPurchaseOrderRequest
} from '../../../shared/contracts/purchase-orders'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  './purchasing.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { purchaseOrderSummarySelect, purchaseOrderSummary,
  purchaseOrderRecord } from './purchasing.orders.data'
import { createDraftOrder, replaceDraftOrder } from './purchasing.orders.workflow'

async function canReadPrivateSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function mapPurchaseError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const purchaseOrdersService = {
  async list(context: RpcContext, input: PurchaseOrderListRequest): Promise<PurchaseOrderListResult> {
    if (!isPurchaseOrderListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.supplierPartyId ? { supplierPartyId: input.supplierPartyId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }
    const [total, rows] = await Promise.all([
      db.purchaseOrder.count({ where }),
      db.purchaseOrder.findMany({ where, select: purchaseOrderSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return {
      items: rows.map(purchaseOrderSummary), page: input.page,
      pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize)
    }
  },

  async get(context: RpcContext, input: PurchaseOrderIdRequest): Promise<PurchaseOrderRecord | null> {
    if (!isPurchaseOrderIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    const row = await db.purchaseOrder.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.orderId,
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }, include: { lines: true } })
    return row ? purchaseOrderRecord(row) : null
  },

  async create(context: RpcContext, input: CreatePurchaseOrderRequest): Promise<PurchaseOrderRecord> {
    if (!isCreatePurchaseOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createDraftOrder(tx, actor, input, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseError(error) }
  },

  async replaceDraft(context: RpcContext,
    input: ReplaceDraftPurchaseOrderRequest): Promise<PurchaseOrderRecord> {
    if (!isReplaceDraftPurchaseOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => replaceDraftOrder(tx, actor, input, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseError(error) }
  }
}
