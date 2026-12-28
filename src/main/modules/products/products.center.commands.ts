// src/main/modules/products/products.center.commands.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { isProductCenterCreateRequest, isProductCenterMinimumRequest, type InitialPrice, type ProductCenterCreateRequest, type ProductCenterCreateResult, type ProductCenterMinimumRequest } from '../../../shared/contracts/product-center'
import { prepareProductOpening } from '../inventory/inventory.opening.service'
import { authorizePricingOperation, PRICING_PERMISSIONS, type PricingActor } from '../pricing/pricing.permissions'
import { registerPriceItemInTransaction } from '../pricing/pricing.items.service'
import { authorizeProductOperation, PRODUCT_PERMISSIONS, type ProductActor } from './products.permissions'
import { createProductInTransaction, handleProductWriteError, minimumStockData, productError, productInclude, toProductRecord } from './products.service'

type Tx = Prisma.TransactionClient
interface AuthorizedPrice {
  readonly entry: InitialPrice
  readonly actor: PricingActor
  readonly legalEntityId: string | null
  readonly purchase: boolean
}

export async function createCenterProductInTransaction(
  tx: Tx, actor: ProductActor, request: ProductCenterCreateRequest,
  opening: Awaited<ReturnType<typeof prepareProductOpening>> | null,
  prices: readonly AuthorizedPrice[]
): Promise<ProductCenterCreateResult> {
  // The operation UUID is the product UUID. Retrying an ambiguous request cannot
  // create another product, even after the first product has been deleted.
  if (await tx.product.findUnique({ where: { id: request.requestId }, select: { id: true } }) ||
      await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, resourceType: 'PRODUCT', resourceId: request.requestId }, select: { id: true } })) {
    productError('PRODUCT_DUPLICATE_VALUE')
  }
  if (request.scope) {
    const branch = await tx.branch.findFirst({ where: { tenantId: actor.tenantId, id: request.scope.branchId, legalEntityId: request.scope.legalEntityId,
      status: 'ACTIVE', archivedAt: null, legalEntity: { status: 'ACTIVE', archivedAt: null } }, select: { id: true } })
    if (!branch) throw new RpcFault('ACCESS_DENIED')
  }
  const referenceOpening = request.product.openingStock?.referencePrice === true
  if (referenceOpening && !request.purchase) productError('PRODUCT_OPENING_COST_INVALID')
  const product = await createProductInTransaction(tx, actor, request.product, referenceOpening ? null : opening, request.requestId, request.minimum)
  let sale: ProductCenterCreateResult['sale'] = null, purchase: ProductCenterCreateResult['purchase'] = null
  const additionalSales: InitialPrice[] = request.additionalSales ? [...request.additionalSales] : []
  const extraResults: NonNullable<ProductCenterCreateResult['additionalSales']>[number][] = []
  if (prices.length) {
    const unit = await tx.productUnit.findFirst({ where: { tenantId: actor.tenantId, productId: product.id, productVariantId: null, isBaseUnit: true, status: 'ACTIVE' }, select: { id: true, version: true } })
    if (!unit) productError('PRODUCT_BASE_UNIT_INVALID')
    const now = new Date()
    for (const price of prices) {
      const list = await tx.priceList.findFirst({ where: { tenantId: actor.tenantId, id: price.entry.priceListId,
        legalEntityId: price.legalEntityId, customerGroupKey: null, contractReference: null,
        status: 'ACTIVE', archivedAt: null,
        type: price.purchase ? 'PURCHASE_REFERENCE' : { in: ['RETAIL','WHOLESALE'] } }, select: { id: true } })
      if (!list) throw new RpcFault('INVALID_REQUEST')
      const result = await registerPriceItemInTransaction(tx, price.actor, {
        ...price.entry, productId: product.id, productVariantId: null, productUnitId: unit.id, productUnitVersion: unit.version
      }, price.legalEntityId, now, price.purchase)
      if (price.purchase) purchase = result
      else if (price.entry.priceListId === request.sale?.priceListId) sale = result
      else extraResults.push(result)
    }
  }
  if (extraResults.length !== additionalSales.length) throw new RpcFault('CONFLICT')
  let result = product
  if (referenceOpening && opening) {
    const openingStock = await opening(tx, product.id)
    const record = await tx.product.findFirst({ where: { id: product.id, tenantId: actor.tenantId }, include: productInclude })
    if (!record) productError('PRODUCT_NOT_FOUND')
    result = { ...toProductRecord(record), openingStock }
  }
  return { product: result, sale, purchase, ...(request.additionalSales ? { additionalSales: extraResults } : {}) }
}

export async function createCenterProduct(context: RpcContext, request: ProductCenterCreateRequest): Promise<ProductCenterCreateResult> {
  if (!isProductCenterCreateRequest(request)) productError('PRODUCT_INVALID_REQUEST')
  const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)
  const db = await connectDatabase()
  const opening = request.product.openingStock ? await prepareProductOpening(context, actor, request.product.openingStock) : null
  const prices: AuthorizedPrice[] = []
  const requested: readonly (readonly [InitialPrice | null, boolean])[] = [
    [request.sale, false], ...(request.additionalSales ?? []).map(entry => [entry, false] as const), [request.purchase, true]
  ]
  for (const [entry, purchase] of requested) {
    if (!entry) continue
    const list = await db.priceList.findFirst({ where: { tenantId: actor.tenantId, id: entry.priceListId }, select: { legalEntityId: true } })
    if (!list || (list.legalEntityId !== null && list.legalEntityId !== request.scope?.legalEntityId)) throw new RpcFault('ACCESS_DENIED')
    const priceActor = await authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE, list.legalEntityId)
    if (priceActor.tenantId !== actor.tenantId || priceActor.userId !== actor.userId || priceActor.deviceId !== actor.deviceId) throw new RpcFault('ACCESS_DENIED')
    prices.push({ entry, actor: priceActor, legalEntityId: list.legalEntityId, purchase })
  }
  try {
    return await db.$transaction(tx => createCenterProductInTransaction(tx, actor, request, opening, prices),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 20000 })
  } catch (error) { return handleProductWriteError(error) }
}

export async function setCenterMinimum(context: RpcContext, request: ProductCenterMinimumRequest) {
  if (!isProductCenterMinimumRequest(request)) productError('PRODUCT_INVALID_REQUEST')
  const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)
  const db = await connectDatabase()
  try {
    return await db.$transaction(tx => setCenterMinimumInTransaction(tx, actor, request), { isolationLevel: 'Serializable' })
  } catch (error) { return handleProductWriteError(error) }
}

/** Version-checked threshold update in the caller transaction. */
export async function setCenterMinimumInTransaction(tx: Tx, actor: ProductActor, request: ProductCenterMinimumRequest) {
  const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId },
    select: { version: true, status: true, archivedAt: true, isSystemProtected: true, trackInventory: true,
      allowFractionalQuantity: true, baseUnit: { select: { quantityScale: true, allowsFractionalQuantity: true } } } })
  if (!row) productError('PRODUCT_NOT_FOUND')
  if (row.version !== request.version || row.version >= 2147483647) productError('PRODUCT_VERSION_CONFLICT')
  if (row.isSystemProtected || row.archivedAt || row.status === 'ARCHIVED' || !row.trackInventory || !row.baseUnit) productError('PRODUCT_READ_ONLY')
  const data = minimumStockData(request.minimum, row.baseUnit.quantityScale, row.allowFractionalQuantity && row.baseUnit.allowsFractionalQuantity)
  const result = await tx.product.updateMany({ where: { tenantId: actor.tenantId, id: request.productId, version: request.version },
    data: { ...data, updatedById: actor.userId, version: { increment: 1 } } })
  if (result.count !== 1) productError('PRODUCT_VERSION_CONFLICT')
  const product = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId }, include: productInclude })
  if (!product) productError('PRODUCT_NOT_FOUND')
  return toProductRecord(product)
}
