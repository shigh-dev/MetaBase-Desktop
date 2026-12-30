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
import {authorizeAccounting,ACCOUNTING_PERMISSIONS,requireAccountingDevice} from '../accounting/accounting.access'
import {completePurchaseReturnCredit} from './purchase-returns.credit.service'
import { PurchaseStageFault } from '../purchasing/purchasing.policies'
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
    let stage='authorization'
    try {
      const actor = await authorizePurchaseReturnOperation(context,
        PURCHASE_RETURN_PERMISSIONS.POST, request.legalEntityId, request.branchId)
      const stockActor = await authorizeInventoryOperation(context,
        INVENTORY_PERMISSIONS.MOVEMENTS_POST, request.legalEntityId, request.branchId)
      if (stockActor.tenantId !== actor.tenantId || stockActor.userId !== actor.userId ||
        stockActor.membershipId !== actor.membershipId ||
        stockActor.deviceId !== actor.deviceId || stockActor.sessionId !== actor.sessionId) throw new RpcFault('ACCESS_DENIED')
      const grants=await Promise.all([authorizeAccounting(context,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,request.legalEntityId),authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,request.legalEntityId,request.branchId),authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.VIEW,request.legalEntityId,request.branchId),authorizeInventoryOperation(context,INVENTORY_PERMISSIONS.BALANCES_VIEW,request.legalEntityId,request.branchId),authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW)])
      if(grants.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.membershipId!==actor.membershipId||a.deviceId!==actor.deviceId||a.sessionId!==actor.sessionId))throw new RpcFault('ACCESS_DENIED')
      const sensitiveRead = await mayReadSensitiveSuppliers(context)
      const db = await connectDatabase()
      stage='return-transaction'
      return await db.$transaction(async tx=>{
        const doc=await tx.purchaseReturn.findFirst({where:{tenantId:actor.tenantId,legalEntityId:request.legalEntityId,branchId:request.branchId,id:request.returnId},select:{status:true,approvalReference:true}})
        // Local owner confirms through the lifecycle path; online approval posts stock and credit atomically.
        if(!doc||!['APPROVED','POSTED'].includes(doc.status)||doc.approvalReference?.startsWith('LOCAL_OWNER_RETURN:'))throw new RpcFault('CONFLICT')
        await requireAccountingDevice(tx,actor,request.legalEntityId,request.branchId)
        const result=await postPurchaseReturnStock(tx,actor,request,sensitiveRead)
        await completePurchaseReturnCredit(tx,actor,{legalEntityId:request.legalEntityId,branchId:request.branchId,returnId:request.returnId},sensitiveRead)
        const row=await tx.purchaseReturn.findFirst({where:{tenantId:actor.tenantId,id:request.returnId},include:{lines:true}})
        if(!row)throw new RpcFault('CONFLICT')
        const {findReturnCreditJournals}=await import('./purchase-returns.credit.ledger')
        if((await findReturnCreditJournals(tx,row)).length!==1)throw new RpcFault('CONFLICT')
        return result
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
    } catch (error: unknown) {
      console.warn('[MetaBase] Purchase return posting failed:', {
        requestId: context.requestId, stage,
        code: error instanceof RpcFault ? error.code : error instanceof Prisma.PrismaClientKnownRequestError ? error.code : 'INTERNAL_ERROR',
        reason: error instanceof PurchaseStageFault ? error.reason : undefined
      })
      if (error instanceof RpcFault) throw error
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
        if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
      }
      throw error
    }
  }
}
