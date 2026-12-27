// src\main\modules\sales\sales.orders.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isCreateSalesOrderRequest, isReplaceDraftSalesOrderRequest,
  isSalesOrderIdRequest, isSalesOrderListRequest
} from '../../../shared/contracts/sales/sales-orders'
import type {
  CreateSalesOrderRequest, ReplaceDraftSalesOrderRequest,
  SalesOrderIdRequest, SalesOrderListRequest,
  SalesOrderListResult, SalesOrderRecord
} from '../../../shared/contracts/sales/sales-orders'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { salesOrderSummarySelect, salesOrderSummary,
  salesOrderRecord, readOrderPriceLists } from './sales.orders.data'
import { createSalesDraft, replaceSalesDraft } from './sales.orders.workflow'

async function canViewPrivateCustomers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function mapSalesError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const salesOrdersService = {
  async list(context: RpcContext, input: SalesOrderListRequest): Promise<SalesOrderListResult> {
    if (!isSalesOrderListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canViewPrivateCustomers(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.customerPartyId ? { customerPartyId: input.customerPartyId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(!sensitiveRead ? { customer: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }
    const [total, rows] = await Promise.all([
      db.salesOrder.count({ where }),
      db.salesOrder.findMany({ where, select: salesOrderSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(salesOrderSummary), page: input.page,
      pageSize: input.pageSize, total,
      totalPages: Math.ceil(total / input.pageSize) }
  },

  async get(context: RpcContext, input: SalesOrderIdRequest): Promise<SalesOrderRecord | null> {
    if (!isSalesOrderIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canViewPrivateCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      const row = await tx.salesOrder.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.orderId,
        ...(!sensitiveRead ? { customer: { is: {
          privacyLevel: 'TENANT' as const, isSensitive: false
        } } } : {})
      }, include: { lines: {include:{warehouse:{select:{name:true}}}},fulfillmentWarehouse:{select:{name:true}} } })
      if(!row)return null
      const record=salesOrderRecord(row,await readOrderPriceLists(tx,row))
      const names=new Map(row.lines.map(line=>[line.id,line.warehouse?.name??row.fulfillmentWarehouse?.name??null]))
      return {...record,lines:record.lines.map(line=>({...line,warehouseName:names.get(line.id)??null}))}
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },

  async create(context: RpcContext, input: CreateSalesOrderRequest): Promise<SalesOrderRecord> {
    if (!isCreateSalesOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canViewPrivateCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createSalesDraft(tx, actor, input, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapSalesError(error) }
  },

  async replaceDraft(context: RpcContext, input: ReplaceDraftSalesOrderRequest): Promise<SalesOrderRecord> {
    if (!isReplaceDraftSalesOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canViewPrivateCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => replaceSalesDraft(tx, actor, input, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapSalesError(error) }
  }
}
