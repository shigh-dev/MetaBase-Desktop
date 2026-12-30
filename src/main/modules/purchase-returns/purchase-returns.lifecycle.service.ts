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
import { authorizeAccounting,ACCOUNTING_PERMISSIONS,requireAccountingDevice } from '../accounting/accounting.access'
import { transitionPurchaseReturn } from './purchase-returns.lifecycle.workflow'
import { PurchaseStageFault } from '../purchasing/purchasing.policies'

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
    let stage = 'authorization'
    try {
      const permission = input.action === 'APPLY_APPROVAL' ?
        PURCHASE_RETURN_PERMISSIONS.APPROVE : PURCHASE_RETURN_PERMISSIONS.MANAGE
      const actor = await authorizePurchaseReturnOperation(context, permission,
        input.legalEntityId, input.branchId)
      if (input.action === 'CONFIRM_LOCAL') {
        const others = await Promise.all([
          authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.LOCAL, input.legalEntityId, input.branchId),
          authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' }),
          authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW, input.legalEntityId, input.branchId),
          // LOCAL authorizes this specific owner-only atomic return, not arbitrary stock posting.
          // The workflow independently checks owner assignment, device, approval and stock evidence.
          authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,input.legalEntityId,input.branchId),
          authorizePurchaseReturnOperation(context,PURCHASE_RETURN_PERMISSIONS.VIEW,input.legalEntityId,input.branchId),
          authorizeAccounting(context,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,input.legalEntityId),
          authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW)
        ])
        if (others.some(other => other.tenantId !== actor.tenantId || other.userId !== actor.userId ||
          other.membershipId !== actor.membershipId || other.deviceId !== actor.deviceId ||
          other.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
      }
      const sensitiveRead = await canReadSensitiveSuppliers(context)
      const db = await connectDatabase()
      stage = 'return-transaction'
      return await db.$transaction(async tx => {if(input.action==='CONFIRM_LOCAL')await requireAccountingDevice(tx,actor,input.legalEntityId,input.branchId);return transitionPurchaseReturn(tx,actor,input,sensitiveRead)}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
    } catch (error: unknown) {
      console.warn('[MetaBase] Purchase return lifecycle failed:', {
        requestId: context.requestId, action: input.action, stage,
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
