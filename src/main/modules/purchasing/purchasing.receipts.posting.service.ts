// src\main\modules\purchasing\purchasing.receipts.posting.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPostGoodsReceiptRequest } from '../../../shared/contracts/goods-receipt-posting'
import type { PostGoodsReceiptRequest } from '../../../shared/contracts/goods-receipt-posting'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { postGoodsReceipt } from './purchasing.receipts.posting.workflow'

async function mayReadSensitive(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchasingReceiptPostingService = {
  async post(context: RpcContext, request: PostGoodsReceiptRequest) {
    if (!isPostGoodsReceiptRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.RECEIPTS_POST, request.legalEntityId, request.branchId)
    const stockActor = await authorizeInventoryOperation(context,
      INVENTORY_PERMISSIONS.MOVEMENTS_POST, request.legalEntityId, request.branchId)
    if (stockActor.tenantId !== actor.tenantId || stockActor.userId !== actor.userId ||
      stockActor.membershipId !== actor.membershipId) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await mayReadSensitive(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => postGoodsReceipt(tx, actor,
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
