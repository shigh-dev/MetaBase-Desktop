// src/main/modules/sales/sales.deliveries.draft.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { isCreateSalesDeliveryDraftRequest, isSalesDeliveryIdRequest,
  isSalesDeliveryListRequest, isSalesDeliverySourceRequest, isSalesDeliverySourceResult } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { CreateSalesDeliveryDraftRequest, SalesDeliveryIdRequest,
  SalesDeliveryListRequest, SalesDeliveryListResult, SalesDeliveryRecord, SalesDeliverySourceRequest, SalesDeliverySourceResult } from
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
  async sources(context: RpcContext, input: SalesDeliverySourceRequest): Promise<SalesDeliverySourceResult> {
    if (!isSalesDeliverySourceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.DELIVERIES_MANAGE, input.legalEntityId, input.branchId)
    await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW, input.legalEntityId, input.branchId)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const search = input.search.trim()
      const eligibleLine:Prisma.SalesOrderLineWhereInput={status:'CONFIRMED',isStockItem:true,requiresDelivery:true,requiresLotTracking:false,
        requiresSerialTracking:false,requiresExpiryCheck:false,deliveredQuantityScaled:0n,reservedQuantityScaled:0n,allocatedQuantityScaled:0n,
        cancelledQuantityScaled:0n,confirmedQuantityScaled:{gt:0n},deliveryNoteLines:{none:{deliveryNote:{status:{not:'CANCELLED'}}}}}
      const where: Prisma.SalesOrderWhereInput = {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        status: {in:['CONFIRMED','PARTIALLY_DELIVERED']}, confirmedAt: {not: null}, approvedAt: {not: null}, approvalReference: {not: null},
        requiresApproval: true, creditCheckPassed: true, fulfillmentPolicy: 'CHECK_ON_DELIVERY',
        allowBackorder: false, expectedLineCount: {gte: 1, lte: 100},
        fulfillmentWarehouse: {is: {status: 'ACTIVE', archivedAt: null, allowShipping: true, allowSalesFulfillment: true, isVirtualWarehouse: false,
          isQuarantineWarehouse: false, requireLocationTracking: false, requireBinTracking: false}},
        customer: {is: {status: 'ACTIVE', mergedIntoPartyId: null, roles: {some: {roleType: 'CUSTOMER', status: 'ACTIVE'}},
          ...(!sensitive ? {privacyLevel: 'TENANT', isSensitive: false} : {})}},
        lines:{some:eligibleLine},
        ...(search ? {OR: [{orderCode: {contains: search}}, {customer: {is: {displayName: {contains: search}}}}]} : {})
      }
      const total = await tx.salesOrder.count({where})
      const rows = await tx.salesOrder.findMany({where, orderBy: [{createdAt: 'desc'}, {id: 'desc'}],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        select: {id: true, legalEntityId: true, branchId: true, orderCode: true, version: true, expectedLineCount: true,
          fulfillmentWarehouseId: true, fulfillmentWarehouse: {select: {name: true}}, customer: {select: {displayName: true}},
          lines: {where:eligibleLine,orderBy: {lineNumber: 'asc'}, take: 101, select: {id: true, productNameSnapshot: true,warehouseId:true,warehouse:{select:{name:true}},
            unitNameSnapshot: true, unitCodeSnapshot: true, confirmedQuantityScaled: true, quantityScale: true}}}})
      const result: SalesDeliverySourceResult = {page: input.page, pageSize: input.pageSize, total,
        totalPages: Math.ceil(total / input.pageSize), items: rows.map(row => {
          if (!row.fulfillmentWarehouseId || !row.fulfillmentWarehouse || row.lines.length<1||row.lines.length>row.expectedLineCount)
            throw new RpcFault('CONFLICT')
          return {id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId, version: row.version,
            orderCode: row.orderCode, customerName: row.customer.displayName, warehouseId: row.fulfillmentWarehouseId,
            warehouseName: row.fulfillmentWarehouse.name, lines: row.lines.map(line => {
              if (line.confirmedQuantityScaled === null) throw new RpcFault('CONFLICT')
              return {id: line.id,warehouseId:line.warehouseId??row.fulfillmentWarehouseId!,warehouseName:line.warehouse?.name??row.fulfillmentWarehouse!.name, productName: line.productNameSnapshot, unitName: line.unitNameSnapshot ?? line.unitCodeSnapshot ?? '—',
                quantityScaled: line.confirmedQuantityScaled.toString(), quantityScale: line.quantityScale}
            })}
        })}
      if (!isSalesDeliverySourceResult(result, input)) throw new RpcFault('CONFLICT')
      return result
    })
  },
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
