// src\main\modules\purchase-returns\purchase-returns.draft.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest,
  PurchaseReturnIdRequest, PurchaseReturnListRequest, PurchaseReturnListResult,
  PurchaseReturnRecord } from '../../../shared/contracts/purchase-returns'
import {
  isCreatePurchaseReturnDraftRequest, isReplacePurchaseReturnDraftRequest,
  isPurchaseReturnIdRequest, isPurchaseReturnListRequest
} from '../../../shared/contracts/purchase-returns'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { purchaseReturnSummarySelect, purchaseReturnSummary,
  purchaseReturnRecord } from './purchase-returns.data'
import { createPurchaseReturnDraft, replacePurchaseReturnDraft } from
  './purchase-returns.draft.workflow'

async function canReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function mapReturnError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const purchaseReturnsDraftService = {
  async list(context: RpcContext, input: PurchaseReturnListRequest): Promise<PurchaseReturnListResult> {
    if (!isPurchaseReturnListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.supplierPartyId ? { supplierPartyId: input.supplierPartyId } : {}),
      ...(input.originalPurchaseInvoiceId ? {
        originalPurchaseInvoiceId: input.originalPurchaseInvoiceId
      } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }
    const [total, rows] = await Promise.all([
      db.purchaseReturn.count({ where }),
      db.purchaseReturn.findMany({ where, select: purchaseReturnSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(purchaseReturnSummary), page: input.page,
      pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) }
  },

  async get(context: RpcContext, input: PurchaseReturnIdRequest): Promise<PurchaseReturnRecord | null> {
    if (!isPurchaseReturnIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    const row = await db.purchaseReturn.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.returnId,
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }, include: { lines: true } })
    return row ? purchaseReturnRecord(row) : null
  },

  async create(context: RpcContext,
    input: CreatePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> {
    if (!isCreatePurchaseReturnDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createPurchaseReturnDraft(tx, actor,
        input, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapReturnError(error) }
  },

  async replaceDraft(context: RpcContext,
    input: ReplacePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> {
    if (!isReplacePurchaseReturnDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => replacePurchaseReturnDraft(tx, actor,
        input, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapReturnError(error) }
  }
}
