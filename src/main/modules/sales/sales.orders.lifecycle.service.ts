// src/main/modules/sales/sales.orders.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { SalesOrderLifecycleScope, CancelDraftSalesOrderRequest,
  SalesOrderLifecycleReadiness, ConfirmLocalSalesOrderRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import { isSalesOrderLifecycleScope, isCancelDraftSalesOrderRequest, isConfirmLocalSalesOrderRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesOrderSummary } from '../../../shared/contracts/sales/sales-orders'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { inspectSalesOrderLifecycle } from './sales.orders.lifecycle.eligibility'
import { TAX_PERMISSIONS, authorizeTaxOperation } from '../tax/tax.permissions'
import { cancelSalesOrderDraft, confirmLocalSalesOrder, planLocalSalesConfirmation } from './sales.orders.lifecycle.workflow'

async function sensitiveCustomers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function mapError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const salesOrderLifecycleService = {
  async readiness(context: RpcContext, input: SalesOrderLifecycleScope):
    Promise<SalesOrderLifecycleReadiness> {
    if (!isSalesOrderLifecycleScope(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    const canReadSensitive = await sensitiveCustomers(context)
    let localAllowed = true
    try {
      await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_LOCAL_CONFIRM, input.legalEntityId, input.branchId)
      await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_MANAGE, input.legalEntityId, input.branchId)
      await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') localAllowed = false
      else throw error
    }
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const current = await tx.salesOrder.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.orderId
      }, include: { lines: true } })
      if (!current) throw new RpcFault('INVALID_REQUEST')
      const result = await inspectSalesOrderLifecycle(tx, actor, current, canReadSensitive)
      if (current.status !== 'DRAFT') return result
      if (!localAllowed) return { ...result, localConfirmationBlocker: 'LOCAL_PERMISSION_REQUIRED' as const }
      const plan = await planLocalSalesConfirmation(tx, actor, current, canReadSensitive)
      return { ...result, canConfirm: plan.blocker === null, localConfirmationBlocker: plan.blocker }
    }, { timeout: 30000 })
  },
  async confirmLocal(context: RpcContext, input: ConfirmLocalSalesOrderRequest): Promise<SalesOrderSummary> {
    if (!isConfirmLocalSalesOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_LOCAL_CONFIRM,
      input.legalEntityId, input.branchId)
    await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_MANAGE, input.legalEntityId, input.branchId)
    await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)
    const canReadSensitive = await sensitiveCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => confirmLocalSalesOrder(tx, actor, input, canReadSensitive),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 })
    } catch (error: unknown) { return mapError(error) }
  },
  async cancelDraft(context: RpcContext, input: CancelDraftSalesOrderRequest):
    Promise<SalesOrderSummary> {
    if (!isCancelDraftSalesOrderRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const canReadSensitive = await sensitiveCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) =>
        cancelSalesOrderDraft(tx, actor, input, canReadSensitive),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapError(error) }
  }
}
