// src\main\modules\sales\sales.orders.reservations.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { isSalesOrderReservationReadinessRequest } from
  '../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import type { SalesOrderReservationReadinessRequest,
  SalesOrderReservationReadiness } from
  '../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { inspectSalesReservationReadiness } from './sales.orders.reservations.eligibility'

async function sensitiveCustomers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const salesOrderReservationService = {
  async readiness(context: RpcContext, input: SalesOrderReservationReadinessRequest):
    Promise<SalesOrderReservationReadiness> {
    if (!isSalesOrderReservationReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.ORDERS_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_VIEW,
      input.legalEntityId, input.branchId)
    const canReadSensitive = await sensitiveCustomers(context)
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const order = await tx.salesOrder.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, id: input.orderId
      }, include: { lines: true } })
      if (!order) throw new RpcFault('INVALID_REQUEST')
      return inspectSalesReservationReadiness(tx, actor, order, canReadSensitive)
    })
  }
}
