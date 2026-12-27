// src/main/modules/purchasing/purchasing.receipts.inspection.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse } from './purchasing.orders.eligibility'
import { verifyAppliedPurchaseApproval } from './purchasing.orders.approval'

type Tx = Prisma.TransactionClient
type ReceiptScope = { legalEntityId: string; branchId: string; warehouseId: string;
  purchaseOrderId: string | null; supplierPartyId: string | null }

async function receiptOrderWhere(tx: Tx, actor: PurchasingActor, receipt: ReceiptScope, sensitiveRead: boolean) {
  if (!receipt.purchaseOrderId || !receipt.supplierPartyId) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseOrderScope(tx, actor, receipt.legalEntityId, receipt.branchId)
  await verifyPurchaseSupplier(tx, actor, receipt.supplierPartyId, sensitiveRead)
  await verifyPurchaseReceivingWarehouse(tx, actor, receipt.legalEntityId, receipt.branchId, receipt.warehouseId)
  return { tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, id: receipt.purchaseOrderId,
    supplierPartyId: receipt.supplierPartyId, OR:[{lines:{some:{warehouseId:receipt.warehouseId}}},{receivingWarehouseId:receipt.warehouseId,lines:{some:{warehouseId:null}}}] }
}

type ApprovalOrder = { id: string; legalEntityId: string; branchId: string; approvalReference: string | null;
  approvedById: string | null; approvedAt: Date | null; status: string;
  allowOverReceiving: boolean; requireApproval: boolean }

async function verifyOrder<T extends ApprovalOrder>(tx: Tx, actor: PurchasingActor, order: T | null): Promise<T> {
  if (!order || !['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status) ||
    order.allowOverReceiving || !order.requireApproval) throw new RpcFault('INVALID_REQUEST')
  await verifyAppliedPurchaseApproval(tx, actor, order)
  return order
}

export async function verifyGoodsReceiptInspectionScope(
  tx: Tx, actor: PurchasingActor, receipt: ReceiptScope, sensitiveRead: boolean
): Promise<void> {
  const where = await receiptOrderWhere(tx, actor, receipt, sensitiveRead)
  const order = await tx.purchaseOrder.findFirst({ where, select: { id: true, legalEntityId: true,
    branchId: true, approvalReference: true, approvedById: true, approvedAt: true,
    status: true, allowOverReceiving: true, requireApproval: true } })
  await verifyOrder(tx, actor, order)
}

export async function loadVerifiedReceiptPostingOrder(
  tx: Tx, actor: PurchasingActor, receipt: ReceiptScope, sensitiveRead: boolean
) {
  const where = await receiptOrderWhere(tx, actor, receipt, sensitiveRead)
  const order = await tx.purchaseOrder.findFirst({ where, include: { lines: true } })
  return verifyOrder(tx, actor, order)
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
  const [location, bin] = await Promise.all([
    storageLocationId ? tx.storageLocation.findFirst({ where: {
      ...scope, id: storageLocationId, status: 'ACTIVE', archivedAt: null,
      allowReceiving: true, allowPutaway: true, isQuarantineLocation: false
    }, select: { id: true } }) : null,
    storageBinId ? tx.storageBin.findFirst({ where: {
      ...scope, id: storageBinId, storageLocationId: storageLocationId ?? undefined,
      status: 'ACTIVE', archivedAt: null, allowPutaway: true, isQuarantineBin: false
    }, select: { id: true } }) : null
  ])
  if ((storageLocationId && !location) || (storageBinId && !bin)) throw new RpcFault('INVALID_REQUEST')
}
