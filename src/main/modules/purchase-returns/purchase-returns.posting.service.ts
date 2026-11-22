// src\main\modules\purchase-returns\purchase-returns.posting.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPostPurchaseReturnRequest } from '../../../shared/contracts/purchase-return-posting'
import type { PostPurchaseReturnRequest, PostPurchaseReturnResult } from
  '../../../shared/contracts/purchase-return-posting'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { postPurchaseReturnStock } from './purchase-returns.posting.workflow'

async function mayReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseReturnPostingService = {
  async post(context: RpcContext, request: PostPurchaseReturnRequest):
    Promise<PostPurchaseReturnResult> {
    if (!isPostPurchaseReturnRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context,
      PURCHASE_RETURN_PERMISSIONS.POST, request.legalEntityId, request.branchId)
    const stockActor = await authorizeInventoryOperation(context,
      INVENTORY_PERMISSIONS.MOVEMENTS_POST, request.legalEntityId, request.branchId)
    if (stockActor.tenantId !== actor.tenantId || stockActor.userId !== actor.userId ||
      stockActor.membershipId !== actor.membershipId ||
      stockActor.sessionId !== actor.sessionId) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await mayReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => postPurchaseReturnStock(tx, actor,
        request, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
