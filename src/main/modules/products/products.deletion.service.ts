// src/main/modules/products/products.deletion.service.ts

import { inspectOpeningCancellation, cancelProductOpening } from '../inventory/inventory.opening.reversal.service'
import type { OpeningCancellation } from '../inventory/inventory.opening.reversal.service'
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

// A projection with no quantities, valuation or ledger provenance is configuration,
// not inventory history. Retain all actual movements, counts and tracking records.
const emptyStockBalanceFilter = {
  status: { in: ['CURRENT', 'STALE'] },
  onHandQuantityScaled: 0n,
  reservedQuantityScaled: 0n,
  availableQuantityScaled: 0n,
  quarantinedQuantityScaled: 0n,
  damagedQuantityScaled: 0n,
  OR: [{ inventoryValueMinor: null }, { inventoryValueMinor: 0n }],
  lotId: null,
  lastMovementId: null,
  lastMovementEventId: null,
  lastMovementPostedAt: null,
  sourceMovementCount: 0n,
  sourceEventWatermark: null,
  sourceLedgerHash: null,
  failureReasonCode: null
} satisfies Prisma.StockBalanceWhereInput

// Copy only structured business fields to the deletion audit. Never copy free-text
// notes, external references or credentials into the redacted audit payload.
const priceHistorySelection = {
  id: true, eventId: true, legalEntityId: true, branchId: true,
  priceListItemId: true, branchPriceId: true, productVariantId: true,
  unitId: true, unitOwnerKey: true, currencyCode: true,
  source: true, changeType: true, reason: true,
  oldUnitPriceScaled: true, newUnitPriceScaled: true, unitPriceScale: true,
  oldCompareAtPriceScaled: true, newCompareAtPriceScaled: true,
  oldMinimumAllowedPriceScaled: true, newMinimumAllowedPriceScaled: true,
  oldTaxIncluded: true, newTaxIncluded: true, oldStatus: true, newStatus: true,
  effectiveAt: true, occurredAt: true, actorUserId: true, originDeviceId: true,
  approvalReference: true, sourceEventId: true, sourceReference: true,
  idempotencyKey: true, aggregateVersion: true, schemaVersion: true
} as const satisfies Prisma.PriceChangeSelect

type PriceHistoryRow = Prisma.PriceChangeGetPayload<{ select: typeof priceHistorySelection }>

function snapshotPriceHistory(row: PriceHistoryRow) {
  return {
    id: row.id, eventId: row.eventId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    priceListItemId: row.priceListItemId, branchPriceId: row.branchPriceId,
    productVariantId: row.productVariantId, unitId: row.unitId, unitOwnerKey: row.unitOwnerKey,
    currencyCode: row.currencyCode, source: row.source, changeType: row.changeType, reason: row.reason,
    oldUnitPriceScaled: row.oldUnitPriceScaled?.toString() ?? null,
    newUnitPriceScaled: row.newUnitPriceScaled?.toString() ?? null,
    unitPriceScale: row.unitPriceScale,
    oldCompareAtPriceScaled: row.oldCompareAtPriceScaled?.toString() ?? null,
    newCompareAtPriceScaled: row.newCompareAtPriceScaled?.toString() ?? null,
    oldMinimumAllowedPriceScaled: row.oldMinimumAllowedPriceScaled?.toString() ?? null,
    newMinimumAllowedPriceScaled: row.newMinimumAllowedPriceScaled?.toString() ?? null,
    oldTaxIncluded: row.oldTaxIncluded, newTaxIncluded: row.newTaxIncluded,
    oldStatus: row.oldStatus, newStatus: row.newStatus,
    effectiveAt: row.effectiveAt.toISOString(), occurredAt: row.occurredAt.toISOString(),
    actorUserId: row.actorUserId, originDeviceId: row.originDeviceId,
    aggregateVersion: row.aggregateVersion, schemaVersion: row.schemaVersion
  }
}

interface ProductDeletionPlan {
  readonly preview: ProductDeletePreview
  readonly opening: OpeningCancellation | null
  readonly emptyBalanceCount: number
  readonly priceHistory: ReturnType<typeof snapshotPriceHistory>[]
}

async function planProductDeletion(tx: Prisma.TransactionClient, tenantId: string, row: UnusedProductCandidate, capabilities: ProductDeletionCapabilities, authorization?: { context: RpcContext; actor: ProductActor }): Promise<ProductDeletionPlan> {
  if (!capabilities.manage) throw new RpcFault('ACCESS_DENIED')
  if (row.isSystemProtected) throw new RpcFault('PRODUCT_READ_ONLY')
  const c = row._count
  if ([c.stockReservations, c.stockLots, c.serialNumbers, c.stockAllocations, c.stockTransferLines].some(n => n > 0)) {
    throw new RpcFault('PRODUCT_DELETE_INVENTORY')
  }
  if ([c.purchaseOrderLines, c.goodsReceiptLines, c.purchaseInvoiceLines, c.purchaseReturnLines, c.salesOrderLines, c.deliveryNoteLines, c.salesInvoiceLines, c.salesReturnLines].some(n => n > 0)) {
    throw new RpcFault('PRODUCT_DELETE_COMMERCIAL')
  }
  if (c.discountRules > 0 || c.taxRules > 0) throw new RpcFault('PRODUCT_DELETE_FISCAL')
  const scope = { tenantId, productId: row.id }
  const emptyBalances = c.stockBalances === 0 ? [] : await tx.stockBalance.findMany({
    where: { ...scope, ...emptyStockBalanceFilter },
    orderBy: { id: 'asc' },
    select: { id: true, projectionVersion: true, updatedAt: true, status: true }
  })
  let opening: OpeningCancellation | null = null
  if (c.stockMovements || c.stockCountLines) {
    if (!authorization || authorization.actor.tenantId !== tenantId) throw new RpcFault('PRODUCT_DELETE_INVENTORY')
    opening = await inspectOpeningCancellation(tx, authorization.context, authorization.actor, row.id)
  }
  // Archived records may only be repaired through an explicitly authorized pristine opening reversal.
  if (row.status === 'ARCHIVED' && (!authorization || !opening?.posted.length)) throw new RpcFault('PRODUCT_READ_ONLY')
  if ((opening?.posted.length ?? 0) !== c.stockMovements ||
    (opening?.posted.length ?? 0) + (opening?.pending.length ?? 0) !== c.stockCountLines ||
    emptyBalances.length + (opening?.balanceIds.length ?? 0) !== c.stockBalances) throw new RpcFault('PRODUCT_DELETE_INVENTORY')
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
  if ((media.length > 0 && !capabilities.media) || ((c.priceListItems > 0 || c.branchPrices > 0 || c.priceChanges > 0) && !capabilities.pricing)) throw new RpcFault('PRODUCT_DELETE_CONFIGURATION_PERMISSION')

  const listPrices = c.priceListItems === 0 ? [] : await tx.priceListItem.findMany({
    where: scope, orderBy: { id: 'asc' }, select: { id: true, version: true, priceList: { select: { isSystemProtected: true } },
      _count: { select: { priceChanges: { where: { NOT: scope } }, sourceBranchPrices: { where: { NOT: scope } } } } }
  })
  const branchPrices = c.branchPrices === 0 ? [] : await tx.branchPrice.findMany({
    where: scope, orderBy: { id: 'asc' }, select: { id: true, version: true, _count: { select: { priceChanges: { where: { NOT: scope } } } } }
  })
  if (listPrices.some(price => price.priceList.isSystemProtected)) throw new RpcFault('PRODUCT_DELETE_PROTECTED_CHILD')
  if (listPrices.some(price => price._count.priceChanges > 0 || price._count.sourceBranchPrices > 0) || branchPrices.some(price => price._count.priceChanges > 0)) {
    throw new RpcFault('PRODUCT_DELETE_PRICE_HISTORY')
  }
  if (listPrices.length !== c.priceListItems || branchPrices.length !== c.branchPrices) {
    throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }

  const history = c.priceChanges === 0 ? [] : await tx.priceChange.findMany({
    where: scope, orderBy: { id: 'asc' }, select: priceHistorySelection
  })
  if (history.length !== c.priceChanges) throw new RpcFault('PRODUCT_DELETE_CHANGED')

  const listIds = new Set(listPrices.map(price => price.id))
  const branchIds = new Set(branchPrices.map(price => price.id))

  // Only ordinary price configuration events belonging to the product may be
  // archived into the audit. External/approved events and foreign links stay protected.
  if (history.some(event =>
    event.approvalReference !== null || event.sourceEventId !== null ||
    event.sourceReference !== null || event.idempotencyKey !== null ||
    (event.source === 'PRICE_LIST_ITEM'
      ? event.priceListItemId === null || !listIds.has(event.priceListItemId) || event.branchPriceId !== null
      : event.source !== 'BRANCH_PRICE' || event.branchPriceId === null ||
        !branchIds.has(event.branchPriceId) || event.priceListItemId !== null)
  )) throw new RpcFault('PRODUCT_DELETE_PRICE_HISTORY')

  const priceHistory = history.map(snapshotPriceHistory)
  const fingerprint = digest([tenantId, row.id, row.code, row.version, row.status, c,
    media.map(asset => [asset.id, asset.version, asset.status]),
    listPrices.map(price => [price.id, price.version]),
    branchPrices.map(price => [price.id, price.version]),
    emptyBalances.map(balance => [balance.id, balance.projectionVersion, balance.updatedAt.toISOString(), balance.status]),
    priceHistory, opening?.evidence ?? []])
  return {
    opening,
    preview: { mode: opening?.posted.length ? 'REVERSE_OPENING' : 'DELETE', openingCount: c.stockCountLines, productId: row.id, version: row.version, fingerprint, mediaCount: media.length,
      priceCount: listPrices.length + branchPrices.length, variantCount: c.variants, barcodeCount: c.barcodes },
    emptyBalanceCount: emptyBalances.length,
    priceHistory
  }
}

export async function inspectProductDeletion(tx: Prisma.TransactionClient, tenantId: string, row: UnusedProductCandidate, capabilities: ProductDeletionCapabilities, authorization?: { context: RpcContext; actor: ProductActor }): Promise<ProductDeletePreview> {
  return (await planProductDeletion(tx, tenantId, row, capabilities, authorization)).preview
}

async function appendProductDeletionAudit(tx: Prisma.TransactionClient, actor: ProductActor, row: UnusedProductCandidate, plan: ProductDeletionPlan, reversals: Awaited<ReturnType<typeof cancelProductOpening>>): Promise<void> {
  const { preview } = plan
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `products.deletion.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    orderBy: { chainSequence: 'desc' }, select: { chainSequence: true, eventHash: true } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const actionCode = preview.mode === 'REVERSE_OPENING' ? 'PRODUCT_DELETE_OPENING_REVERSAL' : 'PRODUCT_DELETE'
  const afterSnapshot = preview.mode === 'REVERSE_OPENING' ? { status: 'ARCHIVED', version: row.version + 1, reversals } : null
  const beforeSnapshot = {
    code: row.code, version: row.version, status: row.status, dependencies: { ...row._count },
    detachedMediaCount: preview.mediaCount, deletedPriceCount: preview.priceCount,
    deletedEmptyBalanceCount: plan.emptyBalanceCount,
    deletedPriceHistoryCount: plan.priceHistory.length,
    openingEvidence: plan.opening?.evidence ?? [],
    priceHistory: plan.priceHistory
  }
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, actorUserId: actor.userId, originNodeKey, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash, actionCode, resourceId: row.id, occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, actorUserId: actor.userId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode, resourceType: 'PRODUCT', resourceId: row.id, resourceCodeSnapshot: row.code,
    resourceVersionBefore: row.version, beforeSnapshot, afterSnapshot: afterSnapshot ?? Prisma.DbNull,
    ...(afterSnapshot ? { resourceVersionAfter: row.version + 1, afterStateHash: digest(afterSnapshot), isFinancialEvent: true } : {}),
    beforeStateHash: digest(beforeSnapshot), hasFieldChanges: true, isSecurityRelevant: true,
    containsPersonalData: false, containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'products.deletion.v1', payloadRedacted: true,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash,
    eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1, occurredAt
  }, select: { id: true } })
}

export async function deleteUnusedProductInTransaction(tx: Prisma.TransactionClient, actor: ProductActor, productId: string, version: number,
  capabilities: ProductDeletionCapabilities, fingerprint: string, context?: RpcContext): Promise<DeleteProductResult> {
  const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: productId }, select: unusedProductSelection })
  if (!row) throw new RpcFault('PRODUCT_NOT_FOUND')
  if (row.version !== version) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  const plan = await planProductDeletion(tx, actor.tenantId, row, capabilities, context ? { context, actor } : undefined)
  const { preview } = plan
  if (preview.fingerprint !== fingerprint) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  const scope = { tenantId: actor.tenantId, productId }
  if (plan.opening && !context) throw new RpcFault('ACCESS_DENIED')
  const reversals = plan.opening && context ? await cancelProductOpening(tx, context, actor, plan.opening) : []
  if (preview.mediaCount > 0) {
    const detached = await tx.mediaAsset.updateMany({ where: { ...scope, ownershipScope: 'TENANT', kind: 'IMAGE', status: { in: ['READY', 'ARCHIVED', 'FAILED'] } },
      data: { productId: null, productVariantId: null, status: 'ARCHIVED', archivedAt: new Date(), updatedById: actor.userId, version: { increment: 1 } } })
    const deleted = await tx.mediaAsset.updateMany({ where: { ...scope, ownershipScope: 'TENANT', kind: 'IMAGE', status: 'DELETED' },
      data: { productId: null, productVariantId: null, updatedById: actor.userId, version: { increment: 1 } } })
    if (detached.count + deleted.count !== preview.mediaCount) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  if (plan.emptyBalanceCount > 0) {
    const balances = await tx.stockBalance.deleteMany({ where: { ...scope, ...emptyStockBalanceFilter } })
    if (balances.count !== plan.emptyBalanceCount) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  if (plan.priceHistory.length > 0) {
    const history = await tx.priceChange.deleteMany({ where: scope })
    if (history.count !== plan.priceHistory.length) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  if (preview.priceCount > 0) {
    const branch = await tx.branchPrice.deleteMany({ where: scope })
    const list = await tx.priceListItem.deleteMany({ where: scope })
    if (branch.count + list.count !== preview.priceCount) throw new RpcFault('PRODUCT_DELETE_CHANGED')
  }
  await tx.productBarcode.deleteMany({ where: scope })
  // Fail closed on every balance dimension, not just those returned by the opening plan.
  const remaining = await tx.stockBalance.count({ where: { ...scope, OR: [
    { status: { not: 'CURRENT' } }, { onHandQuantityScaled: { not: 0n } },
    { availableQuantityScaled: { not: 0n } }, { reservedQuantityScaled: { not: 0n } },
    { quarantinedQuantityScaled: { not: 0n } }, { damagedQuantityScaled: { not: 0n } },
    { AND: [{ inventoryValueMinor: { not: null } }, { inventoryValueMinor: { not: 0n } }] }
  ] } })
  if (remaining !== 0) throw new RpcFault('PRODUCT_DELETE_INVENTORY')
  if (preview.mode === 'REVERSE_OPENING') {
    if (row.version >= 2147483647 || (await tx.product.updateMany({ where: { tenantId: actor.tenantId, id: productId, version, isSystemProtected: false },
      data: { status: 'ARCHIVED', archivedAt: new Date(), isSellable: false, isPurchasable: false, isReturnable: false,
        isFeatured: false, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1)
      throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  } else {
    await tx.productAttributeValue.deleteMany({ where: scope })
    await tx.unitConversion.deleteMany({ where: scope })
    await tx.productUnit.deleteMany({ where: scope })
    await tx.productVariant.deleteMany({ where: scope })
    const deleted = await tx.product.deleteMany({ where: { tenantId: actor.tenantId, id: productId, version, isSystemProtected: false } })
    if (deleted.count !== 1) throw new RpcFault('PRODUCT_VERSION_CONFLICT')
  }
  await appendProductDeletionAudit(tx, actor, row, plan, reversals)
  return { deleted: true, mode: preview.mode, productId: row.id, version: row.version }
}
