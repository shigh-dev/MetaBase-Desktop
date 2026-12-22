// src/main/modules/products/products.center.read.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { stockLevel, effectiveStockMinimum, isProductCenterListRequest, isProductCenterDetailRequest, type ProductCenterListRequest, type ProductCenterDetailRequest, type ProductCenterListResult, type ProductCenterItem, type ProductCenterScope, type ProductCenterDetailResult } from '../../../shared/contracts/product-center'
import type { InventoryBranchScope } from '../../../shared/contracts/inventory-validation'
import type { ProductRecord } from '../../../shared/contracts/products'
import { readDashboardAlertConfiguration } from '../dashboard/dashboard-alert-settings.service'
import { readProductStock } from '../inventory/inventory.product-stock.read'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'
import { authorizeProductOperation, PRODUCT_PERMISSIONS, type ProductActor } from './products.permissions'
import { listProductsInTransaction, productError, productInclude, toProductRecord } from './products.service'

export async function authorizeCenterScope(context: RpcContext, scope: InventoryBranchScope | null, history = false): Promise<ProductActor> {
  const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.VIEW)
  if (scope) {
    const [inventory, warehouse] = await Promise.all([
      authorizeInventoryOperation(context, history ? INVENTORY_PERMISSIONS.MOVEMENTS_VIEW : INVENTORY_PERMISSIONS.BALANCES_VIEW, scope.legalEntityId, scope.branchId),
      authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW, scope.legalEntityId, scope.branchId)
    ])
    if ([inventory, warehouse].some(a => a.tenantId !== actor.tenantId || a.userId !== actor.userId || a.deviceId !== actor.deviceId)) throw new RpcFault('ACCESS_DENIED')
  }
  return actor
}

export async function assertCenterBranch(tx: Prisma.TransactionClient, tenantId: string, scope: InventoryBranchScope) {
  if (!await tx.branch.findFirst({ where: { tenantId, id: scope.branchId, legalEntityId: scope.legalEntityId, status: 'ACTIVE', archivedAt: null,
    legalEntity: { status: 'ACTIVE', archivedAt: null } }, select: { id: true } })) throw new RpcFault('ACCESS_DENIED')
}

async function joinStock(tx: Prisma.TransactionClient, tenantId: string, request: ProductCenterScope | null, products: readonly ProductRecord[]): Promise<ProductCenterItem[]> {
  if (!request) return products.map(product => ({ product, stock: null, level: null }))
  await assertCenterBranch(tx, tenantId, request)
  if (request.warehouseId && !await tx.warehouse.findFirst({ where: { tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId, id: request.warehouseId }, select: { id: true } })) throw new RpcFault('ACCESS_DENIED')
  const scope = { tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId, ...(request.warehouseId ? { warehouseId: request.warehouseId } : {}) }
  const [stocks, configuration] = await Promise.all([readProductStock(tx, scope, products), readDashboardAlertConfiguration(tx, { tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId })])
  return products.map(product => {
    const stock = stocks.get(product.id)!.summary
    return { product, stock, level: stockLevel(stock, effectiveStockMinimum(product.minimumStock ?? null, configuration?.lowStockUnits)) }
  })
}

export async function listCenterProducts(context: RpcContext, request: ProductCenterListRequest): Promise<ProductCenterListResult> {
  if (!isProductCenterListRequest(request)) productError('PRODUCT_INVALID_REQUEST')
  const actor = await authorizeCenterScope(context, request.scope)
  const db = await connectDatabase()
  return db.$transaction(async tx => {
    const result = await listProductsInTransaction(tx, actor.tenantId, { ...request.query, status: request.query.status ?? 'VISIBLE' })
    return { ...result, tenantId: actor.tenantId, scope: request.scope, items: await joinStock(tx, actor.tenantId, request.scope, result.items) }
  }, { isolationLevel: 'Serializable' })
}

export async function readCenterProduct(context: RpcContext, request: ProductCenterDetailRequest): Promise<ProductCenterDetailResult> {
  if (!isProductCenterDetailRequest(request)) productError('PRODUCT_INVALID_REQUEST')
  const actor = await authorizeCenterScope(context, request.scope)
  const db = await connectDatabase()
  return db.$transaction(async tx => {
    const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId }, include: productInclude })
    if (!row) productError('PRODUCT_NOT_FOUND')
    return { ...(await joinStock(tx, actor.tenantId, request.scope, [toProductRecord(row)]))[0], scope: request.scope }
  }, { isolationLevel: 'Serializable' })
}
