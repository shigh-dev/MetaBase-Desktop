// src/main/modules/pricing/pricing.items.service.ts
// Tenant-scoped, optimistic-version PriceListItem operations.
// Every write appends a PriceChange event in the same transaction.

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPriceListItemListRequest,
  isCreatePriceListItemRequest,
  isUpdatePriceListItemRequest,
  isChangePriceListItemStatusRequest
} from '../../../shared/contracts/pricing'
import type {
  PriceListItemValues, PriceListItemRecord, PriceListItemListRequest,
  PriceListItemListResult, CreatePriceListItemRequest,
  UpdatePriceListItemRequest, ChangePriceListItemStatusRequest,
  PriceListItemStatus, PriceChangeReason
} from '../../../shared/contracts/pricing'
import { parseScaledInteger } from '../../platform/money/money'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

type Tx = Prisma.TransactionClient

type RecordRow = Prisma.PriceListItemGetPayload<{
  include: { product: { select: { name: true; code: true } }; variant: {
    select: { name: true; displayName: true; variantKey: true }
  }; unit: { select: { name: true } } }
}>

const include = {
  product: { select: { name: true, code: true } },
  variant: { select: { name: true, displayName: true, variantKey: true } },
  unit: { select: { name: true } }
} as const satisfies Prisma.PriceListItemInclude

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function notFound(): never { throw new RpcFault('INVALID_REQUEST') }
function conflict(): never { throw new RpcFault('INVALID_REQUEST') }
function iso(value: Date | null): string | null { return value?.toISOString() ?? null }
function nullable(value: string | null): string | null { return value?.trim() || null }
function periodOverlap(a: Date, aEnd: Date | null, b: Date, bEnd: Date | null): boolean {
  return a.getTime() < (bEnd?.getTime() ?? Infinity) &&
    b.getTime() < (aEnd?.getTime() ?? Infinity)
}
function scaledEqual(a: bigint, aScale: number, b: bigint, bScale: number): boolean {
  return a * 10n ** BigInt(bScale) === b * 10n ** BigInt(aScale)
}
function targetKey(variantId: string | null): string {
  return variantId === null ? 'BASE' : `VARIANT:${variantId}`
}
function toRecord(row: RecordRow): PriceListItemRecord {
  return {
    id: row.id, tenantId: row.tenantId, priceListId: row.priceListId,
    productId: row.productId, productVariantId: row.productVariantId,
    unitId: row.unitId, unitOwnerKey: row.unitOwnerKey,
    currencyCode: row.currencyCode, targetKey: row.targetKey,
    status: row.status, unitPriceScaled: row.unitPriceScaled.toString(),
    unitPriceScale: row.unitPriceScale,
    compareAtPriceScaled: row.compareAtPriceScaled?.toString() ?? null,
    minimumAllowedPriceScaled: row.minimumAllowedPriceScaled?.toString() ?? null,
    maximumAllowedPriceScaled: row.maximumAllowedPriceScaled?.toString() ?? null,
    minimumQuantityScaled: row.minimumQuantityScaled.toString(),
    quantityScale: row.quantityScale, taxIncluded: row.taxIncluded,
    allowDiscount: row.allowDiscount,
    requiresApprovalBelowMinimum: row.requiresApprovalBelowMinimum,
    priority: row.priority, sortOrder: row.sortOrder,
    sourceReference: row.sourceReference, internalNotes: row.internalNotes,
    effectiveFrom: row.effectiveFrom.toISOString(), effectiveUntil: iso(row.effectiveUntil),
    activatedAt: iso(row.activatedAt), suspendedAt: iso(row.suspendedAt),
    supersededAt: iso(row.supersededAt), archivedAt: iso(row.archivedAt),
    productName: row.product.name, productCode: row.product.code,
    variantName: row.variant?.displayName ?? row.variant?.name ?? row.variant?.variantKey ?? null,
    unitName: row.unit.name, version: row.version,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}
function valuesData(values: PriceListItemValues, currencyCode: string) {
  return {
    priceListId: values.priceListId, productId: values.productId,
    productVariantId: values.productVariantId,
    unitId: values.unitId, unitOwnerKey: values.unitOwnerKey,
    currencyCode, targetKey: targetKey(values.productVariantId),
    unitPriceScaled: parseScaledInteger(values.unitPriceScaled),
    unitPriceScale: values.unitPriceScale,
    compareAtPriceScaled: values.compareAtPriceScaled === null
      ? null : parseScaledInteger(values.compareAtPriceScaled),
    minimumAllowedPriceScaled: values.minimumAllowedPriceScaled === null
      ? null : parseScaledInteger(values.minimumAllowedPriceScaled),
    maximumAllowedPriceScaled: values.maximumAllowedPriceScaled === null
      ? null : parseScaledInteger(values.maximumAllowedPriceScaled),
    minimumQuantityScaled: parseScaledInteger(values.minimumQuantityScaled),
    quantityScale: values.quantityScale, taxIncluded: values.taxIncluded,
    allowDiscount: values.allowDiscount,
    requiresApprovalBelowMinimum: values.requiresApprovalBelowMinimum,
    priority: values.priority, sortOrder: values.sortOrder,
    sourceReference: nullable(values.sourceReference),
    internalNotes: nullable(values.internalNotes),
    effectiveFrom: new Date(values.effectiveFrom),
    effectiveUntil: values.effectiveUntil ? new Date(values.effectiveUntil) : null
  }
}

async function references(
  tx: Tx, tenantId: string, values: PriceListItemValues, requireLive: boolean
) {
  const list = await tx.priceList.findFirst({
    where: { tenantId, id: values.priceListId }
  })
  if (!list || list.isSystemProtected || list.status === 'ARCHIVED' ||
      list.status === 'EXPIRED') invalid()
  if (requireLive && list.status !== 'ACTIVE') invalid()
  if (values.unitPriceScale !== list.unitPriceScale) invalid()

  const product = await tx.product.findFirst({
    where: { tenantId, id: values.productId, status: { in: ['ACTIVE', 'DRAFT'] }, archivedAt: null },
    select: { id: true, status: true, isSellable: true, isPurchasable: true }
  })
  if (!product) invalid()
  if (requireLive && product.status !== 'ACTIVE') invalid()
  if (requireLive && list.type !== 'PURCHASE_REFERENCE' && !product.isSellable) invalid()
  if (requireLive && list.type === 'PURCHASE_REFERENCE' && !product.isPurchasable) invalid()

  if (values.productVariantId !== null) {
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId, productId: values.productId, id: values.productVariantId,
        status: requireLive ? 'ACTIVE' : { in: ['ACTIVE', 'DRAFT'] },
        archivedAt: null
      }, select: { id: true }
    })
    if (!variant) invalid()
  }

  const unit = await tx.unit.findFirst({
    where: {
      id: values.unitId, ownerKey: values.unitOwnerKey,
      status: 'ACTIVE'
    }, select: { id: true }
  })
  if (!unit) invalid()
  const productUnits = await tx.productUnit.findMany({
    where: {
      tenantId, productId: values.productId, unitId: values.unitId,
      unitOwnerKey: values.unitOwnerKey, status: 'ACTIVE',
      OR: values.productVariantId === null
        ? [{ productVariantId: null }]
        : [{ productVariantId: null }, { productVariantId: values.productVariantId }]
    }, select: { id: true, quantityScale: true }
  })
  if (!productUnits.some((assigned) => values.quantityScale <= assigned.quantityScale)) invalid()
  // Minimum and maximum are expressed at the same scale as the unit price.
  const proposed = parseScaledInteger(values.unitPriceScaled)
  if (values.minimumAllowedPriceScaled !== null &&
      proposed < parseScaledInteger(values.minimumAllowedPriceScaled)) invalid()
  if (values.maximumAllowedPriceScaled !== null &&
      proposed > parseScaledInteger(values.maximumAllowedPriceScaled)) invalid()

  const first = new Date(values.effectiveFrom)
  const last = values.effectiveUntil === null ? null : new Date(values.effectiveUntil)
  if ((list.effectiveFrom && first < list.effectiveFrom) ||
      (list.effectiveUntil && (!last || last > list.effectiveUntil)) ||
      (last && last <= first)) invalid()
  // Future-dated ACTIVE prices are allowed; the resolver filters by 'at'.
  // Expired prices cannot be newly activated.
  if (requireLive && last !== null && last <= new Date()) invalid()

  return list
}

async function ensureNoActiveOverlap(
  tx: Tx, tenantId: string, values: PriceListItemValues,
  excludeId?: string
): Promise<void> {
  const others = await tx.priceListItem.findMany({
    where: {
      tenantId, priceListId: values.priceListId, productId: values.productId,
      targetKey: targetKey(values.productVariantId),
      unitId: values.unitId, unitOwnerKey: values.unitOwnerKey,
      status: 'ACTIVE',
      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: {
      minimumQuantityScaled: true, quantityScale: true,
      effectiveFrom: true, effectiveUntil: true
    }
  })
  const amount = parseScaledInteger(values.minimumQuantityScaled)
  const first = new Date(values.effectiveFrom)
  const last = values.effectiveUntil ? new Date(values.effectiveUntil) : null
  if (others.some((other) => scaledEqual(
    amount, values.quantityScale, other.minimumQuantityScaled, other.quantityScale
  ) && periodOverlap(first, last, other.effectiveFrom, other.effectiveUntil))) invalid()
}

async function writeEvent(
  tx: Tx, actor: { userId: string; tenantId: string; deviceId: string },
  row: {
    id: string; priceListId: string; productId: string; productVariantId: string | null;
    unitId: string; unitOwnerKey: string; currencyCode: string;
    unitPriceScaled: bigint; unitPriceScale: number;
    compareAtPriceScaled: bigint | null; minimumAllowedPriceScaled: bigint | null;
    taxIncluded: boolean; status: PriceListItemStatus; effectiveFrom: Date;
  },
  changeType: 'CREATED' | 'PRICE_UPDATED' | 'ACTIVATED' | 'SUSPENDED' | 'SUPERSEDED' | 'ARCHIVED',
  old?: { unitPriceScaled: bigint; compareAtPriceScaled: bigint | null;
    minimumAllowedPriceScaled: bigint | null; taxIncluded: boolean; status: PriceListItemStatus },
  reason: PriceChangeReason = 'MANUAL', reasonDetail: string | null = null
): Promise<void> {
  const list = await tx.priceList.findFirst({
    where: { tenantId: actor.tenantId, id: row.priceListId },
    select: { legalEntityId: true }
  })
  if (!list) notFound()
  await tx.priceChange.create({
    data: {
      tenantId: actor.tenantId, legalEntityId: list.legalEntityId,
      branchId: null, priceListItemId: row.id, branchPriceId: null,
      productId: row.productId, productVariantId: row.productVariantId,
      unitId: row.unitId, unitOwnerKey: row.unitOwnerKey,
      currencyCode: row.currencyCode,
      source: 'PRICE_LIST_ITEM', changeType, reason,
      oldUnitPriceScaled: old?.unitPriceScaled ?? null,
      newUnitPriceScaled: row.unitPriceScaled,
      unitPriceScale: row.unitPriceScale,
      oldCompareAtPriceScaled: old?.compareAtPriceScaled ?? null,
      newCompareAtPriceScaled: row.compareAtPriceScaled,
      oldMinimumAllowedPriceScaled: old?.minimumAllowedPriceScaled ?? null,
      newMinimumAllowedPriceScaled: row.minimumAllowedPriceScaled,
      oldTaxIncluded: old?.taxIncluded ?? null,
      newTaxIncluded: row.taxIncluded,
      oldStatus: old?.status ?? null, newStatus: row.status,
      effectiveAt: row.effectiveFrom,
      actorUserId: actor.userId, originDeviceId: actor.deviceId,
      reasonDetail,
    }
  })
}

function mapWriteFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2003', 'P2025'].includes(error.code)) invalid()
    if (error.code === 'P2034') throw new RpcFault('BUSY')
  }
  throw error
}

const allowed: Record<PriceListItemStatus, readonly PriceListItemStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'SUPERSEDED'],
  SUSPENDED: ['ACTIVE', 'SUPERSEDED', 'ARCHIVED'],
  SUPERSEDED: ['ARCHIVED'],
  ARCHIVED: []
}

class PricingItemsService {
  async list(context: RpcContext, request: PriceListItemListRequest): Promise<PriceListItemListResult> {
    if (!isPriceListItemListRequest(request)) invalid()
    const principal = context.principal
    if (principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const parent = await db.priceList.findFirst({
      where: { tenantId: principal.tenantId, id: request.priceListId },
      select: { legalEntityId: true }
    })
    if (!parent) notFound()
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.VIEW, parent.legalEntityId)
    const where: Prisma.PriceListItemWhereInput = {
      tenantId: actor.tenantId, priceListId: request.priceListId,
      ...(request.productId ? { productId: request.productId } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {})
    }
    const [rows, total] = await Promise.all([
      db.priceListItem.findMany({ where, include,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize }),
      db.priceListItem.count({ where })
    ])
    return { items: rows.map(toRecord), total, page: request.page, pageSize: request.pageSize }
  }

  async create(context: RpcContext, request: CreatePriceListItemRequest): Promise<PriceListItemRecord> {
    if (!isCreatePriceListItemRequest(request)) invalid()
    const principal = context.principal
    if (principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const parent = await db.priceList.findFirst({
      where: { tenantId: principal.tenantId, id: request.priceListId },
      select: { legalEntityId: true }
    })
    if (!parent) notFound()
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE, parent.legalEntityId)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const priceList = await references(tx, actor.tenantId, request, false)
        const row = await tx.priceListItem.create({
          data: {
            ...valuesData(request, priceList.currencyCode), tenantId: actor.tenantId,
            status: 'DRAFT', createdById: actor.userId,
            updatedById: actor.userId, originDeviceId: actor.deviceId
          }, include
        })
        await writeEvent(tx, actor, row, 'CREATED')
        return toRecord(row)
      })
    } catch (error: unknown) { return mapWriteFailure(error) }
  }

  async update(context: RpcContext, request: UpdatePriceListItemRequest): Promise<PriceListItemRecord> {
    if (!isUpdatePriceListItemRequest(request)) invalid()
    const principal = context.principal
    if (principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const parent = await db.priceList.findFirst({
      where: { tenantId: principal.tenantId, id: request.priceListId },
      select: { legalEntityId: true }
    })
    if (!parent) notFound()
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE, parent.legalEntityId)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await tx.priceListItem.findFirst({
          where: { tenantId: actor.tenantId, priceListId: request.priceListId, id: request.priceListItemId },
          include
        })
        if (!current) notFound()
        if (current.version !== request.version) conflict()
        if (current.status === 'ARCHIVED' || current.status === 'SUPERSEDED') invalid()
        const list = await references(tx, actor.tenantId, request, current.status === 'ACTIVE')
        if (current.status !== 'DRAFT' && (
          current.productId !== request.productId ||
          current.productVariantId !== request.productVariantId ||
          current.unitId !== request.unitId || current.unitOwnerKey !== request.unitOwnerKey ||
          current.quantityScale !== request.quantityScale ||
          current.minimumQuantityScaled !== BigInt(request.minimumQuantityScaled) ||
          current.unitPriceScale !== request.unitPriceScale ||
          current.effectiveFrom.toISOString() !== request.effectiveFrom
        )) invalid()
        if (current.status === 'ACTIVE') await ensureNoActiveOverlap(
          tx, actor.tenantId, request, current.id
        )
        const changed = await tx.priceListItem.updateMany({
          where: { tenantId: actor.tenantId, priceListId: list.id,
            id: current.id, version: request.version },
          data: { ...valuesData(request, list.currencyCode),
            updatedById: actor.userId, version: { increment: 1 } }
        })
        if (changed.count !== 1) conflict()
        const saved = await tx.priceListItem.findFirst({
          where: { tenantId: actor.tenantId, id: current.id }, include
        })
        if (!saved) notFound()
        await writeEvent(tx, actor, saved, 'PRICE_UPDATED', current)
        return toRecord(saved)
      })
    } catch (error: unknown) { return mapWriteFailure(error) }
  }

  async changeStatus(context: RpcContext, request: ChangePriceListItemStatusRequest): Promise<PriceListItemRecord> {
    if (!isChangePriceListItemStatusRequest(request)) invalid()
    const principal = context.principal
    if (principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const parent = await db.priceList.findFirst({
      where: { tenantId: principal.tenantId, id: request.priceListId },
      select: { legalEntityId: true }
    })
    if (!parent) notFound()
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE, parent.legalEntityId)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await tx.priceListItem.findFirst({
          where: { tenantId: actor.tenantId, priceListId: request.priceListId, id: request.priceListItemId }, include
        })
        if (!current) notFound()
        if (current.version !== request.version) conflict()
        if (!allowed[current.status].includes(request.status)) invalid()
        if (request.status === 'ACTIVE') {
          const value: PriceListItemValues = {
            priceListId: current.priceListId, productId: current.productId,
            productVariantId: current.productVariantId,
            unitId: current.unitId, unitOwnerKey: current.unitOwnerKey,
            unitPriceScaled: current.unitPriceScaled.toString(),
            unitPriceScale: current.unitPriceScale,
            compareAtPriceScaled: current.compareAtPriceScaled?.toString() ?? null,
            minimumAllowedPriceScaled: current.minimumAllowedPriceScaled?.toString() ?? null,
            maximumAllowedPriceScaled: current.maximumAllowedPriceScaled?.toString() ?? null,
            minimumQuantityScaled: current.minimumQuantityScaled.toString(),
            quantityScale: current.quantityScale,
            taxIncluded: current.taxIncluded,
            allowDiscount: current.allowDiscount,
            requiresApprovalBelowMinimum: current.requiresApprovalBelowMinimum,
            priority: current.priority, sortOrder: current.sortOrder,
            sourceReference: current.sourceReference, internalNotes: current.internalNotes,
            effectiveFrom: current.effectiveFrom.toISOString(), effectiveUntil: iso(current.effectiveUntil)
          }
          await references(tx, actor.tenantId, value, true)
          await ensureNoActiveOverlap(tx, actor.tenantId, value, current.id)
        }
        const now = new Date()
        const update = await tx.priceListItem.updateMany({
          where: { tenantId: actor.tenantId, id: current.id, priceListId: current.priceListId,
            version: request.version },
          data: {
            status: request.status, updatedById: actor.userId,
            version: { increment: 1 },
            ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
            ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
            ...(request.status === 'SUPERSEDED' ? { supersededAt: now } : {}),
            ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {})
          }
        })
        if (update.count !== 1) conflict()
        const saved = await tx.priceListItem.findFirst({
          where: { tenantId: actor.tenantId, id: current.id }, include
        })
        if (!saved) notFound()
        await writeEvent(tx, actor, saved,
          request.status === 'ACTIVE' ? 'ACTIVATED' :
          request.status === 'SUSPENDED' ? 'SUSPENDED' :
          request.status === 'SUPERSEDED' ? 'SUPERSEDED' : 'ARCHIVED',
          current, request.reason ?? 'MANUAL', nullable(request.reasonDetail ?? null)
        )
        return toRecord(saved)
      })
    } catch (error: unknown) { return mapWriteFailure(error) }
  }
}

export const pricingItemsService = new PricingItemsService()
