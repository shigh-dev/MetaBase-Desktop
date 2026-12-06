// src/main/modules/purchasing/purchasing.receipts.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { GoodsReceiptDraftIdRequest, GoodsReceiptDraftListRequest,
  CreateGoodsReceiptDraftRequest, GoodsReceiptDraftListResult } from '../../../shared/contracts/goods-receipt-drafts'
import { isGoodsReceiptDraftIdRequest, isGoodsReceiptDraftListRequest,
  isCreateGoodsReceiptDraftRequest } from '../../../shared/contracts/goods-receipt-drafts'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { goodsReceiptSummarySelect, goodsReceiptDraftSummary,
  goodsReceiptDraftRecord } from './purchasing.receipts.data'
import { createGoodsReceiptDraft } from './purchasing.receipts.workflow'

async function canReadPrivateSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchasingReceiptsService = {
  async list(context: RpcContext, request: GoodsReceiptDraftListRequest): Promise<GoodsReceiptDraftListResult> {
    if (!isGoodsReceiptDraftListRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.RECEIPTS_VIEW,
      request.legalEntityId, request.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, source: 'PURCHASE_ORDER' as const,
      ...(request.purchaseOrderId ? { purchaseOrderId: request.purchaseOrderId } :
        { purchaseOrderId: { not: null } }),
      ...(!sensitiveRead ? { purchaseOrder: { is: { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } } } : {})
    }
    const [total, rows] = await db.$transaction([
      db.goodsReceipt.count({ where }),
      db.goodsReceipt.findMany({ where, select: goodsReceiptSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    return { items: rows.map(goodsReceiptDraftSummary), page: request.page,
      pageSize: request.pageSize, total, totalPages: Math.ceil(total / request.pageSize) }
  },

  async get(context: RpcContext, request: GoodsReceiptDraftIdRequest) {
    if (!isGoodsReceiptDraftIdRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.RECEIPTS_VIEW,
      request.legalEntityId, request.branchId)
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    const row = await db.goodsReceipt.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, id: request.receiptId,
      source: 'PURCHASE_ORDER',
      ...(!sensitiveRead ? { purchaseOrder: { is: { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } } } : {})
    }, include: { lines: true } })
    return row ? goodsReceiptDraftRecord(row) : null
  },

  async create(context: RpcContext, request: CreateGoodsReceiptDraftRequest) {
    if (!isCreateGoodsReceiptDraftRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.RECEIPTS_MANAGE,
      request.legalEntityId, request.branchId)
    if (request.confirmGoodAndPost === true) {
      const actors = await Promise.all([
        authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.RECEIPTS_LOCAL,
          request.legalEntityId, request.branchId),
        authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' }),
        authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
          request.legalEntityId, request.branchId)
      ])
      if (actors.some(other => other.tenantId !== actor.tenantId || other.userId !== actor.userId ||
        other.membershipId !== actor.membershipId || other.deviceId !== actor.deviceId ||
        other.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
    }
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createGoodsReceiptDraft(tx, actor,
        request, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
        if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
      }
      throw error
    }
  }
}
