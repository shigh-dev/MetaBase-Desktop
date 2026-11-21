// src\main\modules\purchasing\purchasing.orders.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPurchaseOrderTransitionRequest } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import type { PurchaseOrderTransitionRequest } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { transitionPurchaseOrder } from './purchasing.orders.lifecycle.workflow'

async function privateSupplierAccess(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseOrderLifecycleService = {
  async transition(context: RpcContext, request: PurchaseOrderTransitionRequest) {
    if (!isPurchaseOrderTransitionRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const permission = request.action === 'APPLY_APPROVAL' ?
      PURCHASING_PERMISSIONS.ORDERS_APPROVE : PURCHASING_PERMISSIONS.ORDERS_MANAGE
    const actor = await authorizePurchasingOperation(context, permission,
      request.legalEntityId, request.branchId)
    const canReadSensitive = await privateSupplierAccess(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => transitionPurchaseOrder(tx, actor, request,
        canReadSensitive), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
