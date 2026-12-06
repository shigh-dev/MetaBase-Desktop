// src/main/modules/purchase-returns/purchase-returns.lines.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPurchaseReturnLineReadinessRequest } from
  '../../../shared/contracts/purchase-return-line-readiness'
import type { PurchaseReturnLineReadinessRequest,
  PurchaseReturnLineReadinessResult } from '../../../shared/contracts/purchase-return-line-readiness'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { assertPurchaseReturnLinesMatchOriginalInvoice } from
  './purchase-returns.lines.revalidate'
import { inspectPurchaseReturnStockReadiness } from './purchase-returns.lines.stock'

async function canReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseReturnLinesService = {
  async checkReadiness(context: RpcContext,
    input: PurchaseReturnLineReadinessRequest): Promise<PurchaseReturnLineReadinessResult> {
    if (!isPurchaseReturnLineReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.VIEW,
      input.legalEntityId, input.branchId)
    const inventoryActor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.branchId)
    if (inventoryActor.tenantId !== actor.tenantId || inventoryActor.userId !== actor.userId ||
      inventoryActor.membershipId !== actor.membershipId || inventoryActor.sessionId !== actor.sessionId ||
      inventoryActor.deviceId !== actor.deviceId) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const document = await tx.purchaseReturn.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.returnId,
          ...(!sensitiveRead ? { supplier: { is: {
            privacyLevel: 'TENANT' as const, isSensitive: false
          } } } : {})
        }, include: { lines: { take: 101 } } })
        if (!document) throw new RpcFault('INVALID_REQUEST')
        await assertPurchaseReturnLinesMatchOriginalInvoice(tx, actor, document, sensitiveRead)
        const items = await inspectPurchaseReturnStockReadiness(tx, document)
        return { returnId: document.id, version: document.version,
          status: document.status, sourceVerified: true as const,
          stockReady: items.every((item) => item.stockReady), items }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
