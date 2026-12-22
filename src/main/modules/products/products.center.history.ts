// src/main/modules/products/products.center.history.ts
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { isProductCenterHistoryRequest, type ProductCenterHistoryRequest, type ProductCenterHistoryResult } from '../../../shared/contracts/product-center'
import { authorizeCenterScope, assertCenterBranch } from './products.center.read'
import { productError } from './products.service'

export async function readCenterHistory(context: RpcContext, request: ProductCenterHistoryRequest): Promise<ProductCenterHistoryResult> {
  if (!isProductCenterHistoryRequest(request)) productError('PRODUCT_INVALID_REQUEST')
  const actor = await authorizeCenterScope(context, request, true)
  const db = await connectDatabase()
  return db.$transaction(async tx => {
    const scope = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId }
    await assertCenterBranch(tx, actor.tenantId, request)
    if (!await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId }, select: { id: true } })) productError('PRODUCT_NOT_FOUND')
    if (request.warehouseId && !await tx.warehouse.findFirst({ where: { ...scope, id: request.warehouseId }, select: { id: true } })) throw new RpcFault('ACCESS_DENIED')
    const where = { ...scope, productId: request.productId, ...(request.warehouseId ? { warehouseId: request.warehouseId } : {}) }
    const [rows, total] = await Promise.all([
      tx.stockMovement.findMany({ where, skip: (request.page - 1) * request.pageSize, take: request.pageSize,
        orderBy: [{ effectiveAt: 'desc' }, { id: 'desc' }], select: {
          id: true, warehouseId: true, warehouse: { select: { name: true } }, movementType: true, sourceType: true,
          sourceDocumentId: true, baseQuantityDeltaScaled: true, baseQuantityScale: true, effectiveAt: true, occurredAt: true
        } }),
      tx.stockMovement.count({ where })
    ])
    return { items: rows.map(row => ({ id: row.id, warehouseId: row.warehouseId, warehouseName: row.warehouse.name, movementType: row.movementType, sourceType: row.sourceType,
      sourceDocumentId: row.sourceDocumentId, quantity: row.baseQuantityDeltaScaled.toString(), scale: row.baseQuantityScale, effectiveAt: row.effectiveAt.toISOString(), occurredAt: row.occurredAt.toISOString() })),
      total, page: request.page, pageSize: request.pageSize, tenantId: actor.tenantId, productId: request.productId,
      scope: { legalEntityId: request.legalEntityId, branchId: request.branchId, ...(request.warehouseId ? { warehouseId: request.warehouseId } : {}) } }
  }, { isolationLevel: 'Serializable' })
}
