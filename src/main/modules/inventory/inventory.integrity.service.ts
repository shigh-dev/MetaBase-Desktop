// src/main/modules/inventory/inventory.integrity.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isInventoryIntegrityRequest } from '../../../shared/contracts/inventory-integrity'
import type { InventoryIntegrityRequest, InventoryIntegrityResult,
  InventoryIntegrityIssue } from '../../../shared/contracts/inventory-integrity'
import { inventoryReadTenant } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { verifyInventoryWarehouseLedger } from './inventory.integrity.ledger'
import { verifyInventoryWarehouseTransferEvents } from './inventory.integrity.transfers'
import { verifyInventoryWarehouseSerials } from './inventory.integrity.serials'

export const inventoryIntegrityService = {
  async check(context: RpcContext, input: InventoryIntegrityRequest): Promise<InventoryIntegrityResult> {
    if (!isInventoryIntegrityRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await inventoryReadTenant(context)
    for (const permission of [INVENTORY_PERMISSIONS.INTEGRITY_VIEW,
      INVENTORY_PERMISSIONS.BALANCES_VIEW, INVENTORY_PERMISSIONS.TRANSFERS_VIEW]) {
      const actor = await authorizeInventoryOperation(context, permission,
        input.legalEntityId, input.branchId)
      if (actor.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
    }
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx): Promise<InventoryIntegrityResult> => {
        const warehouse = await tx.warehouse.findFirst({ where: { tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          id: input.warehouseId }, select: { id: true } })
        if (!warehouse) throw new RpcFault('INVALID_REQUEST')
        const [ledger, transfers, serials] = await Promise.all([
          verifyInventoryWarehouseLedger(tx, tenantId, input),
          verifyInventoryWarehouseTransferEvents(tx, tenantId, input),
          verifyInventoryWarehouseSerials(tx, tenantId, input)
        ])
        const issues: InventoryIntegrityIssue[] = [
          ...ledger.issues, ...transfers.issues, ...serials.issues]
        const complete = ledger.complete && transfers.complete && serials.complete && issues.length <= 100
        return { legalEntityId: input.legalEntityId, branchId: input.branchId,
          warehouseId: input.warehouseId,
          status: !complete ? 'INCOMPLETE' : issues.length ? 'ISSUES' : 'OK',
          balancesChecked: ledger.balancesChecked,
          ledgerEventsChecked: ledger.ledgerEventsChecked,
          transferEventsChecked: transfers.scanned,
          serialsChecked: serials.scanned,
          issues: issues.slice(0, 100), checkedAt: new Date().toISOString() }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
      throw error
    }
  }
}
