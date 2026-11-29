// src/main/modules/sales/sales.deliveries.posting.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { canSeeSensitiveSalesCustomers } from './sales.deliveries.draft.service'
import { isPostSalesDeliveryRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import type { PostSalesDeliveryRequest, PostSalesDeliveryResult } from
  '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import { postSalesDeliveryStock } from './sales.deliveries.posting.workflow'

export const salesDeliveryPostingService = {
  async post(context: RpcContext, input: PostSalesDeliveryRequest):
    Promise<PostSalesDeliveryResult> {
    if (!isPostSalesDeliveryRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const local = input.confirmed === true
    const actor = await authorizeSalesOperation(context, local ? SALES_PERMISSIONS.DELIVERIES_LOCAL_POST : SALES_PERMISSIONS.DELIVERIES_POST,
      input.legalEntityId, input.branchId)
    if (!local) await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_POST,
      input.legalEntityId, input.branchId)
    const sensitive = await canSeeSensitiveSalesCustomers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => postSalesDeliveryStock(tx, actor, input, sensitive),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
