// src/main/modules/purchasing/purchasing.receipts.inspection.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse } from './purchasing.orders.eligibility'
import { verifyAppliedPurchaseApproval } from './purchasing.orders.approval'

export async function verifyGoodsReceiptInspectionScope(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  receipt: { legalEntityId: string; branchId: string; warehouseId: string;
    purchaseOrderId: string | null; supplierPartyId: string | null },
  sensitiveRead: boolean
): Promise<void> {
  if (!receipt.purchaseOrderId || !receipt.supplierPartyId) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseOrderScope(tx, actor, receipt.legalEntityId, receipt.branchId)
  await verifyPurchaseSupplier(tx, actor, receipt.supplierPartyId, sensitiveRead)
  await verifyPurchaseReceivingWarehouse(tx, actor, receipt.legalEntityId,
    receipt.branchId, receipt.warehouseId)
  const order = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, id: receipt.purchaseOrderId,
    supplierPartyId: receipt.supplierPartyId,
    receivingWarehouseId: receipt.warehouseId
  }, select: { id: true, legalEntityId: true, branchId: true,
    approvalReference: true, approvedById: true, approvedAt: true,
    status: true, allowOverReceiving: true, requireApproval: true } })
  if (!order || !['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status) ||
    order.allowOverReceiving || !order.requireApproval) throw new RpcFault('INVALID_REQUEST')
  await verifyAppliedPurchaseApproval(tx, actor, order)
}

export async function verifyReceiptStorageDestination(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  receipt: { legalEntityId: string; branchId: string; warehouseId: string },
  storageLocationId: string | null, storageBinId: string | null
): Promise<void> {
  const scope = { tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, warehouseId: receipt.warehouseId }
  const warehouse = await tx.warehouse.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, id: receipt.warehouseId, archivedAt: null, status: 'ACTIVE',
    allowReceiving: true, allowPurchaseReceiving: true, isVirtualWarehouse: false
  }, select: { requireLocationTracking: true, requireBinTracking: true,
    isQuarantineWarehouse: true } })
  if (!warehouse || warehouse.isQuarantineWarehouse ||
    (warehouse.requireLocationTracking && !storageLocationId) ||
    (warehouse.requireBinTracking && !storageBinId) ||
    (storageBinId && !storageLocationId)) throw new RpcFault('INVALID_REQUEST')
  if (storageLocationId) {
    const location = await tx.storageLocation.findFirst({ where: {
      ...scope, id: storageLocationId, status: 'ACTIVE', archivedAt: null,
      allowReceiving: true, allowPutaway: true, isQuarantineLocation: false
    }, select: { id: true } })
    if (!location) throw new RpcFault('INVALID_REQUEST')
  }
  if (storageBinId) {
    const bin = await tx.storageBin.findFirst({ where: {
      ...scope, id: storageBinId, storageLocationId: storageLocationId ?? undefined,
      status: 'ACTIVE', archivedAt: null, allowPutaway: true, isQuarantineBin: false
    }, select: { id: true } })
    if (!bin) throw new RpcFault('INVALID_REQUEST')
  }
}
