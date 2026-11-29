// src/main/modules/purchase-returns/purchase-returns.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPurchaseReturnLifecycleRequest } from
  '../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnLifecycleRequest } from
  '../../../shared/contracts/purchase-return-lifecycle-requests'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { transitionPurchaseReturn } from './purchase-returns.lifecycle.workflow'

async function canReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseReturnLifecycleService = {
  async transition(context: RpcContext, input: PurchaseReturnLifecycleRequest) {
    if (!isPurchaseReturnLifecycleRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const permission = input.action === 'APPLY_APPROVAL' ?
      PURCHASE_RETURN_PERMISSIONS.APPROVE : PURCHASE_RETURN_PERMISSIONS.MANAGE
    const actor = await authorizePurchaseReturnOperation(context, permission,
      input.legalEntityId, input.branchId)
    if (input.action === 'CONFIRM_LOCAL') {
      const others = await Promise.all([
        authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.LOCAL, input.legalEntityId, input.branchId),
        authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' }),
        authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW, input.legalEntityId, input.branchId)
      ])
      if (others.some(other => other.tenantId !== actor.tenantId || other.userId !== actor.userId ||
        other.membershipId !== actor.membershipId || other.deviceId !== actor.deviceId ||
        other.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
    }
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => transitionPurchaseReturn(tx, actor,
        input, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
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
