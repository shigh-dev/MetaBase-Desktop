// src/main/modules/purchasing/purchasing.orders.service.ts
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
import { canConfirmLocalOrder } from './purchasing.orders.approval'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import { normalizeProductName, normalizeProductCode } from '../../../shared/contracts/products'
import { canProvisionPurchaseBaseVariant } from './purchasing.orders.eligibility'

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
    const term = input.search?.trim() ?? ''
    const codeTerm = normalizeProductCode(term)
    const nameTerm = normalizeProductName(term)
    const where: Prisma.PurchaseOrderWhereInput = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.supplierPartyId ? { supplierPartyId: input.supplierPartyId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(term ? { OR: [
        ...(codeTerm ? [{ orderCode: { contains: codeTerm } }] : []),
        ...(nameTerm ? [{ supplier: { is: { normalizedName: { contains: nameTerm } } } }] : [])
      ] } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }
    const [total, rows] = await db.$transaction([
      db.purchaseOrder.count({ where }),
      db.purchaseOrder.findMany({ where, select: purchaseOrderSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
    let manage = false
    try {
      const writer = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE, input.legalEntityId, input.branchId)
      manage = writer.tenantId === actor.tenantId && writer.membershipId === actor.membershipId && writer.userId === actor.userId &&
        writer.deviceId === actor.deviceId && writer.sessionId === actor.sessionId
    } catch (error) {
      if (!(error instanceof RpcFault) || error.code !== 'ACCESS_DENIED') throw error
    }
    return db.$transaction(async tx => {
    const row = await tx.purchaseOrder.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.orderId,
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }, include: { lines: {include:{warehouse:{select:{name:true}}}}, supplier: { select: { displayName: true } }, receivingWarehouse: { select: { name: true } } } })
    if (!row) return null
    const codes = [...new Set(row.lines.map(line => line.currencyCode))]
    const currencies = codes.length ? await tx.currency.findMany({ where: { code: { in: codes } },
      select: { code: true, minorUnits: true } }) : []
    const currencyMinorUnits: Partial<Record<string, number>> = {}
    for (const currency of currencies) {
      if (isPurchaseCurrency(currency.code) && Number.isInteger(currency.minorUnits) && currency.minorUnits >= 0 && currency.minorUnits <= 6) currencyMinorUnits[currency.code] = currency.minorUnits
    }
    const record=purchaseOrderRecord(row)
    const names=new Map(row.lines.map(line=>[line.id,line.warehouse?.name??row.receivingWarehouse?.name??null]))
    return { ...record, lines:record.lines.map(line=>({...line,warehouseName:names.get(line.id)??null})), supplierName: row.supplier.displayName,
      warehouseName: row.receivingWarehouse?.name ?? null, currencyMinorUnits,
      canConfirmLocal: manage && row.status === 'DRAFT' && !!row.receivingWarehouseId &&
        await canConfirmLocalOrder(tx, actor, row) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },

  async create(context: RpcContext, input: CreatePurchaseOrderRequest): Promise<PurchaseOrderRecord> {
    if (!isCreatePurchaseOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    if (input.lines.some(line => line.productVariantId === null) &&
      !await canProvisionPurchaseBaseVariant(context, actor)) throw new RpcFault('ACCESS_DENIED')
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
    if (input.lines.some(line => line.productVariantId === null) &&
      !await canProvisionPurchaseBaseVariant(context, actor)) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await canReadPrivateSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => replaceDraftOrder(tx, actor, input, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseError(error) }
  }
}
