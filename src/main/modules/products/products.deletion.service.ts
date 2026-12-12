// src/main/modules/products/products.deletion.service.ts

import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { ProductDeletePreview, DeleteProductResult } from '../../../shared/contracts/products'
import { authorizeProductOperation, PRODUCT_PERMISSIONS } from './products.permissions'
import type { ProductActor } from './products.permissions'
import { authorizePricingOperation, PRICING_PERMISSIONS } from '../pricing/pricing.permissions'

export const unusedProductSelection = {
  id: true, code: true, version: true, isSystemProtected: true, status: true,
  _count: { select: {
    variants: true, barcodes: true, attributeValues: true, productUnits: true, unitConversions: true,
    priceListItems: true, branchPrices: true, priceChanges: true, discountRules: true, taxRules: true,
    stockMovements: true, stockBalances: true, stockReservations: true, stockCountLines: true,
    stockLots: true, serialNumbers: true, stockAllocations: true, stockTransferLines: true,
    purchaseOrderLines: true, goodsReceiptLines: true, purchaseInvoiceLines: true, purchaseReturnLines: true,
    salesOrderLines: true, deliveryNoteLines: true, salesInvoiceLines: true, salesReturnLines: true
  } }
} as const satisfies Prisma.ProductSelect

export type UnusedProductCandidate = Prisma.ProductGetPayload<{ select: typeof unusedProductSelection }>

export interface ProductDeletionCapabilities {
  readonly manage: boolean
  readonly media: boolean
  readonly pricing: boolean
}

async function allowed(authorize: () => Promise<{ tenantId: string; userId: string; deviceId: string }>, actor: ProductActor): Promise<boolean> {
  try {
    const current = await authorize()
    return current.tenantId === actor.tenantId && current.userId === actor.userId && current.deviceId === actor.deviceId
  } catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export async function productDeletionCapabilities(context: RpcContext, actor: ProductActor, productAuthorized = false): Promise<ProductDeletionCapabilities> {
  const manage = productAuthorized || await allowed(() => authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE), actor)
  if (!manage) return { manage: false, media: false, pricing: false }
  const media = await allowed(() => authorizeProductOperation(context, PRODUCT_PERMISSIONS.MEDIA_MANAGE), actor)
  const pricing = await allowed(() => authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE), actor)
  return { manage, media, pricing }
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

export async function inspectProductDeletion(tx: Prisma.TransactionClient, tenantId: string, row: UnusedProductCandidate, capabilities: ProductDeletionCapabilities): Promise<ProductDeletePreview> {
  if (!capabilities.manage) throw new RpcFault('ACCESS_DENIED')
  if (row.isSystemProtected) throw new RpcFault('PRODUCT_READ_ONLY')
  const c = row._count
  if ([c.stockMovements, c.stockBalances, c.stockReservations, c.stockCountLines, c.stockLots, c.serialNumbers, c.stockAllocations, c.stockTransferLines].some(n => n > 0)) {
    throw new RpcFault('PRODUCT_DELETE_INVENTORY')
  }
  if ([c.purchaseOrderLines, c.goodsReceiptLines, c.purchaseInvoiceLines, c.purchaseReturnLines, c.salesOrderLines, c.deliveryNoteLines, c.salesInvoiceLines, c.salesReturnLines].some(n => n > 0)) {
    throw new RpcFault('PRODUCT_DELETE_COMMERCIAL')
  }
  if (c.priceChanges > 0) throw new RpcFault('PRODUCT_DELETE_PRICE_HISTORY')
  if (c.discountRules > 0 || c.taxRules > 0) throw new RpcFault('PRODUCT_DELETE_FISCAL')
  const scope = { tenantId, productId: row.id }
  if (await tx.expenseLine.findFirst({ where: scope, select: { id: true } })) throw new RpcFault('PRODUCT_DELETE_COMMERCIAL')
  if (await tx.taxExemption.findFirst({ where: scope, select: { id: true } })) throw new RpcFault('PRODUCT_DELETE_FISCAL')
  if (await tx.unitConversion.findFirst({ where: { ...scope, isSystemProtected: true }, select: { id: true } })) throw new RpcFault('PRODUCT_DELETE_PROTECTED_CHILD')

  const media = await tx.mediaAsset.findMany({
    where: { OR: [{ productId: row.id }, { productVariant: { is: { tenantId, productId: row.id } } }] },
    orderBy: { id: 'asc' },
    select: { id: true, tenantId: true, productId: true, productVariantId: true, ownershipScope: true, kind: true, status: true, version: true,
      productVariant: { select: { tenantId: true, productId: true } },
      _count: { select: { userProfileAvatars: true, userProfileCovers: true, userProfilePhotoHistory: true, businessProfileLogos: true, branchProfileLogos: true, attachments: true } } }
  })
  if (media.some(asset => asset.tenantId !== tenantId || asset.productId !== row.id || asset.ownershipScope !== 'TENANT' || asset.kind !== 'IMAGE' ||
    (asset.productVariantId !== null && (asset.productVariant?.tenantId !== tenantId || asset.productVariant?.productId !== row.id)) ||
    Object.values(asset._count).some(count => count > 0))) throw new RpcFault('PRODUCT_DELETE_MEDIA_SHARED')
  if (media.some(asset => !['READY', 'ARCHIVED', 'FAILED', 'DELETED'].includes(asset.status))) throw new RpcFault('PRODUCT_DELETE_MEDIA_BUSY')
  if ((media.length > 0 && !capabilities.media) || ((c.priceListItems > 0 || c.branchPrices > 0) && !capabilities.pricing)) throw new RpcFault('PRODUCT_DELETE_CONFIGURATION_PERMISSION')

  const listPrices = c.priceListItems === 0 ? [] : await tx.priceListItem.findMany({
    where: scope, orderBy: { id: 'asc' }, select: { id: true, version: true, priceList: { select: { isSystemProtected: true } },
      _count: { select: { priceChanges: true, sourceBranchPrices: { where: { NOT: scope } } } } }
  })
  const branchPrices = c.branchPrices === 0 ? [] : await tx.branchPrice.findMany({
    where: scope, orderBy: { id: 'asc' }, select: { id: true, version: true, _count: { select: { priceChanges: true } } }
  })
  if (listPrices.some(price => price.priceList.isSystemProtected)) throw new RpcFault('PRODUCT_DELETE_PROTECTED_CHILD')
  if (listPrices.some(price => price._count.priceChanges > 0 || price._count.sourceBranchPrices > 0) || branchPrices.some(price => price._count.priceChanges > 0)) {
    throw new RpcFault('PRODUCT_DELETE_PRICE_HISTORY')
  }
  const fingerprint = digest([tenantId, row.id, row.code, row.version, row.status, c,
    media.map(asset => [asset.id, asset.version, asset.status]), listPrices.map(price => [price.id, price.version]), branchPrices.map(price => [price.id, price.version])])
  return { productId: row.id, version: row.version, fingerprint, mediaCount: media.length,
    priceCount: listPrices.length + branchPrices.length, variantCount: c.variants, barcodeCount: c.barcodes }
}

async function appendProductDeletionAudit(tx: Prisma.TransactionClient, actor: ProductActor, row: UnusedProductCandidate, preview: ProductDeletePreview): Promise<void> {
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `products.deletion.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const actionCode = 'PRODUCT_DELETE'
  const beforeSnapshot = { code: row.code, version: row.version, status: row.status, dependencies: { ...row._count }, detachedMediaCount: preview.mediaCount, deletedPriceCount: preview.priceCount }
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, actorUserId: actor.userId, originNodeKey, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash, actionCode, resourceId: row.id, occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot: null }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, actorUserId: actor.userId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode, resourceType: 'PRODUCT', resourceId: row.id, resourceCodeSnapshot: row.code,
    resourceVersionBefore: row.version, beforeSnapshot, afterSnapshot: Prisma.DbNull,
    beforeStateHash: digest(beforeSnapshot), hasFieldChanges: true, isSecurityRelevant: true,
    containsPersonalData: false, containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'products.deletion.v1', payloadRedacted: true,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1, occurredAt
  }, select: { id: true } })
}

export async function deleteUnusedProductInTransaction(tx: Prisma.TransactionClient, actor: ProductActor, productId: string, version: number,
  capabilities: ProductDeletionCapabilities, fingerprint: string): Promise<DeleteProductResult> {
  const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: productId }, select: unusedProductSelection })
  if (!row) throw new RpcFault('PRODUCT_NOT_FOUND')
  if (row.version !== version) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  const preview = await inspectProductDeletion(tx, actor.tenantId, row, capabilities)
  if (preview.fingerprint !== fingerprint) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  const scope = { tenantId: actor.tenantId, productId }
  if (preview.mediaCount > 0) {
    const detached = await tx.mediaAsset.updateMany({ where: { ...scope, ownershipScope: 'TENANT', kind: 'IMAGE', status: { in: ['READY', 'ARCHIVED', 'FAILED'] } },
      data: { productId: null, productVariantId: null, status: 'ARCHIVED', archivedAt: new Date(), updatedById: actor.userId, version: { increment: 1 } } })
    const deleted = await tx.mediaAsset.updateMany({ where: { ...scope, ownershipScope: 'TENANT', kind: 'IMAGE', status: 'DELETED' },
      data: { productId: null, productVariantId: null, updatedById: actor.userId, version: { increment: 1 } } })
    if (detached.count + deleted.count !== preview.mediaCount) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  if (preview.priceCount > 0) {
    const branch = await tx.branchPrice.deleteMany({ where: scope })
    const list = await tx.priceListItem.deleteMany({ where: scope })
    if (branch.count + list.count !== preview.priceCount) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  await tx.productBarcode.deleteMany({ where: scope })
  await tx.productAttributeValue.deleteMany({ where: scope })
  await tx.unitConversion.deleteMany({ where: scope })
  await tx.productUnit.deleteMany({ where: scope })
  await tx.productVariant.deleteMany({ where: scope })
  const deleted = await tx.product.deleteMany({ where: { tenantId: actor.tenantId, id: productId, version, isSystemProtected: false } })
  if (deleted.count !== 1) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  await appendProductDeletionAudit(tx, actor, row, preview)
  return { deleted: true, productId: row.id, version: row.version }
}
