// src/main/modules/products/products.deletion.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

export const unusedProductSelection = {
  id: true, version: true, isSystemProtected: true, status: true,
  _count: { select: { mediaAssets: true, priceListItems: true, branchPrices: true, priceChanges: true,
            discountRules: true, taxRules: true, stockMovements: true, stockBalances: true, stockReservations: true,
            stockCountLines: true, stockLots: true, serialNumbers: true, stockAllocations: true, stockTransferLines: true,
            purchaseOrderLines: true, goodsReceiptLines: true, purchaseInvoiceLines: true, purchaseReturnLines: true,
            salesOrderLines: true, deliveryNoteLines: true, salesInvoiceLines: true, salesReturnLines: true } }
} as const satisfies Prisma.ProductSelect

export type UnusedProductCandidate = Prisma.ProductGetPayload<{ select: typeof unusedProductSelection }>

export function hasUnusedProductDependencies(row: UnusedProductCandidate): boolean {
  return Object.values(row._count).some((count) => count > 0)
}

export async function deleteUnusedProductInTransaction(tx: Prisma.TransactionClient, tenantId: string, productId: string, version: number, requireInactive = false): Promise<{ deleted: true; productId: string }> {
  const row = await tx.product.findFirst({ where: { tenantId, id: productId }, select: unusedProductSelection })
  if (!row) throw new RpcFault('PRODUCT_NOT_FOUND')
  if (row.isSystemProtected) throw new RpcFault('PRODUCT_READ_ONLY')
  if (row.version !== version) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  if (requireInactive && row.status === 'ACTIVE') throw new RpcFault('CATALOG_CATEGORY_ACTIVE_PRODUCTS')
  if (hasUnusedProductDependencies(row)) throw new RpcFault('PRODUCT_DEPENDENCIES_EXIST')
  const scope = { tenantId, productId }
  await tx.productBarcode.deleteMany({ where: scope })
  await tx.productAttributeValue.deleteMany({ where: scope })
  await tx.unitConversion.deleteMany({ where: scope })
  await tx.productUnit.deleteMany({ where: scope })
  await tx.productVariant.deleteMany({ where: scope })
  const deleted = await tx.product.deleteMany({ where: { tenantId, id: productId, version, isSystemProtected: false, ...(requireInactive ? { status: { not: 'ACTIVE' } } : {}) } })
  if (deleted.count !== 1) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  return { deleted: true, productId: row.id }
}
