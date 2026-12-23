// src/main/modules/pricing/pricing.items.service.ts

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
  PriceListItemValues,
  PriceListItemRecord,
  PriceListItemListRequest,
  PriceListItemListResult,
  CreatePriceListItemRequest,
  UpdatePriceListItemRequest,
  ChangePriceListItemStatusRequest,
  PriceListItemStatus,
  PriceChangeReason
} from '../../../shared/contracts/pricing'

import {
  isRegisterPriceItemRequest,
  selectDefaultPriceUnit
} from '../../../shared/contracts/price-item-entry'

import type { RegisterPriceItemRequest, RegisteredProductPrices } from '../../../shared/contracts/price-item-entry'

import { isCurrencyMinorUnits } from '../../../shared/contracts/money'
import { parseScaledInteger } from '../../platform/money/money'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'
import type { PricingActor } from './pricing.permissions'

type Tx = Prisma.TransactionClient

const include = {
  product: { select: { name: true, code: true } },
  variant: { select: { name: true, displayName: true, variantKey: true } },
  unit: { select: { name: true } }
} as const satisfies Prisma.PriceListItemInclude

type RecordRow = Prisma.PriceListItemGetPayload<{
  include: typeof include
}>

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function notFound(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null
}

function nullable(value: string | null): string | null {
  return value?.trim() || null
}

function periodOverlap(a: Date, aEnd: Date | null, b: Date, bEnd: Date | null): boolean {
  return a.getTime() < (bEnd?.getTime() ?? Infinity) && b.getTime() < (aEnd?.getTime() ?? Infinity)
}

function scaledEqual(a: bigint, aScale: number, b: bigint, bScale: number): boolean {
  return a * 10n ** BigInt(bScale) === b * 10n ** BigInt(aScale)
}

function targetKey(variantId: string | null): string {
  return variantId === null ? 'BASE' : `VARIANT:${variantId}`
}

function toRecord(row: RecordRow): PriceListItemRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    priceListId: row.priceListId,
    productId: row.productId,
    productVariantId: row.productVariantId,
    unitId: row.unitId,
    unitOwnerKey: row.unitOwnerKey,
    currencyCode: row.currencyCode,
    targetKey: row.targetKey,
    status: row.status,
    unitPriceScaled: row.unitPriceScaled.toString(),
    unitPriceScale: row.unitPriceScale,
    compareAtPriceScaled: row.compareAtPriceScaled?.toString() ?? null,
    minimumAllowedPriceScaled: row.minimumAllowedPriceScaled?.toString() ?? null,
    maximumAllowedPriceScaled: row.maximumAllowedPriceScaled?.toString() ?? null,
    minimumQuantityScaled: row.minimumQuantityScaled.toString(),
    quantityScale: row.quantityScale,
    taxIncluded: row.taxIncluded,
    allowDiscount: row.allowDiscount,
    requiresApprovalBelowMinimum: row.requiresApprovalBelowMinimum,
    priority: row.priority,
    sortOrder: row.sortOrder,
    sourceReference: row.sourceReference,
    internalNotes: row.internalNotes,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: iso(row.effectiveUntil),
    activatedAt: iso(row.activatedAt),
    suspendedAt: iso(row.suspendedAt),
    supersededAt: iso(row.supersededAt),
    archivedAt: iso(row.archivedAt),
    productName: row.product.name,
    productCode: row.product.code,
    variantName: row.variant?.displayName ?? row.variant?.name ?? row.variant?.variantKey ?? null,
    unitName: row.unit.name,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function valuesData(values: PriceListItemValues, currencyCode: string) {
  return {
    priceListId: values.priceListId,
    productId: values.productId,
    productVariantId: values.productVariantId,
    unitId: values.unitId,
    unitOwnerKey: values.unitOwnerKey,
    currencyCode,
    targetKey: targetKey(values.productVariantId),
    unitPriceScaled: parseScaledInteger(values.unitPriceScaled),
    unitPriceScale: values.unitPriceScale,
    compareAtPriceScaled:
      values.compareAtPriceScaled === null ? null : parseScaledInteger(values.compareAtPriceScaled),
    minimumAllowedPriceScaled:
      values.minimumAllowedPriceScaled === null
        ? null
        : parseScaledInteger(values.minimumAllowedPriceScaled),
    maximumAllowedPriceScaled:
      values.maximumAllowedPriceScaled === null
        ? null
        : parseScaledInteger(values.maximumAllowedPriceScaled),
    minimumQuantityScaled: parseScaledInteger(values.minimumQuantityScaled),
    quantityScale: values.quantityScale,
    taxIncluded: values.taxIncluded,
    allowDiscount: values.allowDiscount,
    requiresApprovalBelowMinimum: values.requiresApprovalBelowMinimum,
    priority: values.priority,
    sortOrder: values.sortOrder,
    sourceReference: nullable(values.sourceReference),
    internalNotes: nullable(values.internalNotes),
    effectiveFrom: new Date(values.effectiveFrom),
    effectiveUntil: values.effectiveUntil ? new Date(values.effectiveUntil) : null
  }
}

async function references(
  tx: Tx,
  tenantId: string,
  values: PriceListItemValues,
  requireLive: boolean
) {
  const list = await tx.priceList.findFirst({
    where: { tenantId, id: values.priceListId }
  })

  if (!list || list.isSystemProtected || list.status === 'ARCHIVED' || list.status === 'EXPIRED')
    invalid()

  if (requireLive && list.status !== 'ACTIVE') invalid()

  if (values.unitPriceScale !== list.unitPriceScale) invalid()

  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: values.productId,
      status: { in: ['ACTIVE', 'DRAFT'] },
      archivedAt: null
    },
    select: {
      id: true,
      status: true,
      isSellable: true,
      isPurchasable: true
    }
  })

  if (!product) invalid()

  if (requireLive && product.status !== 'ACTIVE') invalid()

  if (requireLive && list.type !== 'PURCHASE_REFERENCE' && !product.isSellable) invalid()

  if (requireLive && list.type === 'PURCHASE_REFERENCE' && !product.isPurchasable) invalid()

  if (values.productVariantId !== null) {
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId,
        productId: values.productId,
        id: values.productVariantId,
        status: requireLive ? 'ACTIVE' : { in: ['ACTIVE', 'DRAFT'] },
        archivedAt: null
      },
      select: { id: true }
    })

    if (!variant) invalid()
  }

  const unit = await tx.unit.findFirst({
    where: {
      id: values.unitId,
      ownerKey: values.unitOwnerKey,
      status: 'ACTIVE',
      archivedAt: null,
      OR: [{ tenantId: null }, { tenantId }]
    },
    select: { id: true }
  })

  if (!unit) invalid()

  const productUnits = await tx.productUnit.findMany({
    where: {
      tenantId,
      productId: values.productId,
      unitId: values.unitId,
      unitOwnerKey: values.unitOwnerKey,
      status: 'ACTIVE',
      archivedAt: null,
      OR:
        values.productVariantId === null
          ? [{ productVariantId: null }]
          : [{ productVariantId: null }, { productVariantId: values.productVariantId }]
    },
    select: {
      id: true,
      quantityScale: true
    }
  })

  if (!productUnits.some((assigned) => values.quantityScale <= assigned.quantityScale)) invalid()

  const proposed = parseScaledInteger(values.unitPriceScaled)

  if (
    values.minimumAllowedPriceScaled !== null &&
    proposed < parseScaledInteger(values.minimumAllowedPriceScaled)
  )
    invalid()

  if (
    values.maximumAllowedPriceScaled !== null &&
    proposed > parseScaledInteger(values.maximumAllowedPriceScaled)
  )
    invalid()

  const first = new Date(values.effectiveFrom)
  const last = values.effectiveUntil === null ? null : new Date(values.effectiveUntil)

  if (
    (list.effectiveFrom && first < list.effectiveFrom) ||
    (list.effectiveUntil && (!last || last > list.effectiveUntil)) ||
    (last && last <= first)
  )
    invalid()

  if (requireLive && last !== null && last <= new Date()) invalid()

  return list
}

async function ensureNoActiveOverlap(
  tx: Tx,
  tenantId: string,
  values: PriceListItemValues,
  excludeId?: string
): Promise<void> {
  const others = await tx.priceListItem.findMany({
    where: {
      tenantId,
      priceListId: values.priceListId,
      productId: values.productId,
      targetKey: targetKey(values.productVariantId),
      unitId: values.unitId,
      unitOwnerKey: values.unitOwnerKey,
      status: 'ACTIVE',
      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: {
      minimumQuantityScaled: true,
      quantityScale: true,
      effectiveFrom: true,
      effectiveUntil: true
    }
  })

  const amount = parseScaledInteger(values.minimumQuantityScaled)
  const first = new Date(values.effectiveFrom)
  const last = values.effectiveUntil ? new Date(values.effectiveUntil) : null

  if (
    others.some(
      (other) =>
        scaledEqual(
          amount,
          values.quantityScale,
          other.minimumQuantityScaled,
          other.quantityScale
        ) && periodOverlap(first, last, other.effectiveFrom, other.effectiveUntil)
    )
  )
    conflict()
}

async function writeEvent(
  tx: Tx,
  actor: {
    userId: string
    tenantId: string
    deviceId: string
  },
  row: {
    id: string
    priceListId: string
    productId: string
    productVariantId: string | null
    unitId: string
    unitOwnerKey: string
    currencyCode: string
    unitPriceScaled: bigint
    unitPriceScale: number
    compareAtPriceScaled: bigint | null
    minimumAllowedPriceScaled: bigint | null
    taxIncluded: boolean
    status: PriceListItemStatus
    effectiveFrom: Date
  },
  changeType: 'CREATED' | 'PRICE_UPDATED' | 'ACTIVATED' | 'SUSPENDED' | 'SUPERSEDED' | 'ARCHIVED',
  old?: {
    unitPriceScaled: bigint
    compareAtPriceScaled: bigint | null
    minimumAllowedPriceScaled: bigint | null
    taxIncluded: boolean
    status: PriceListItemStatus
  },
  reason: PriceChangeReason = 'MANUAL',
  reasonDetail: string | null = null
): Promise<void> {
  const list = await tx.priceList.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: row.priceListId
    },
    select: { legalEntityId: true }
  })

  if (!list) notFound()

  await tx.priceChange.create({
    data: {
      tenantId: actor.tenantId,
      legalEntityId: list.legalEntityId,
      branchId: null,
      priceListItemId: row.id,
      branchPriceId: null,
      productId: row.productId,
      productVariantId: row.productVariantId,
      unitId: row.unitId,
      unitOwnerKey: row.unitOwnerKey,
      currencyCode: row.currencyCode,
      source: 'PRICE_LIST_ITEM',
      changeType,
      reason,
      oldUnitPriceScaled: old?.unitPriceScaled ?? null,
      newUnitPriceScaled: row.unitPriceScaled,
      unitPriceScale: row.unitPriceScale,
      oldCompareAtPriceScaled: old?.compareAtPriceScaled ?? null,
      newCompareAtPriceScaled: row.compareAtPriceScaled,
      oldMinimumAllowedPriceScaled: old?.minimumAllowedPriceScaled ?? null,
      newMinimumAllowedPriceScaled: row.minimumAllowedPriceScaled,
      oldTaxIncluded: old?.taxIncluded ?? null,
      newTaxIncluded: row.taxIncluded,
      oldStatus: old?.status ?? null,
      newStatus: row.status,
      effectiveAt: row.effectiveFrom,
      actorUserId: actor.userId,
      originDeviceId: actor.deviceId,
      reasonDetail
    }
  })
}

function mapWriteFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (['P2003', 'P2025'].includes(error.code)) invalid()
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

export async function registerPriceItemInTransaction(
  tx: Tx,
  actor: PricingActor,
  request: RegisterPriceItemRequest,
  legalEntityId: string | null,
  at: Date,
  expectedPurchase = false
): Promise<PriceListItemRecord> {
  if (!isRegisterPriceItemRequest(request) || !Number.isFinite(at.getTime())) invalid()
  const list = await tx.priceList.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: request.priceListId
    }
  })

  if (!list) notFound()

  if (
    list.version !== request.priceListVersion ||
    list.legalEntityId !== legalEntityId
  )
    conflict()

  if (list.status !== 'ACTIVE' || list.archivedAt !== null || list.isSystemProtected ||
      (list.effectiveUntil !== null && list.effectiveUntil <= at)) invalid()

  const currency = await tx.currency.findUnique({
    where: { code: list.currencyCode },
    select: { status: true, minorUnits: true }
  })

  if (!currency || currency.status !== 'ACTIVE' || !isCurrencyMinorUnits(currency.minorUnits)) invalid()

  if (expectedPurchase && (list.type !== 'PURCHASE_REFERENCE' ||
      list.customerGroupKey !== null || list.contractReference !== null)) invalid()
  if (request.purchaseReference && list.type !== 'RETAIL' && list.type !== 'WHOLESALE') invalid()

  const purchase = list.type === 'PURCHASE_REFERENCE'

  const product = await tx.product.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: request.productId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      hasVariants: true,
      isSellable: true,
      isPurchasable: true
    }
  })

  if (
    !product ||
    (purchase ? !product.isPurchasable : !product.isSellable) ||
    product.hasVariants !== (request.productVariantId !== null)
  )
    invalid()

  if (request.productVariantId !== null) {
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId: actor.tenantId,
        productId: request.productId,
        id: request.productVariantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: {
        isSellable: true,
        isPurchasable: true
      }
    })

    if (!variant || (purchase ? !variant.isPurchasable : !variant.isSellable)) invalid()
  }

  const units = await tx.productUnit.findMany({
    where: {
      tenantId: actor.tenantId,
      productId: request.productId,
      status: 'ACTIVE',
      archivedAt: null,
      ...(purchase
        ? {
            isPurchaseUnit: true,
            isDefaultPurchaseUnit: true
          }
        : {
            isSalesUnit: true,
            isDefaultSalesUnit: true
          }),
      OR:
        request.productVariantId === null
          ? [{ productVariantId: null }]
          : [{ productVariantId: null }, { productVariantId: request.productVariantId }]
    }
  })

  const unit = selectDefaultPriceUnit(units, request.productVariantId, purchase)

  if (
    !unit ||
    unit.id !== request.productUnitId ||
    unit.version !== request.productUnitVersion
  )
    conflict()

  const now = at

  const start = list.effectiveFrom && list.effectiveFrom > now ? list.effectiveFrom : now

  const values: PriceListItemValues = {
    priceListId: list.id,
    productId: request.productId,
    productVariantId: request.productVariantId,
    unitId: unit.unitId,
    unitOwnerKey: unit.unitOwnerKey,
    unitPriceScaled: request.unitPriceScaled,
    unitPriceScale: list.unitPriceScale,
    compareAtPriceScaled: null,
    minimumAllowedPriceScaled: null,
    maximumAllowedPriceScaled: null,
    minimumQuantityScaled: '0',
    quantityScale: unit.quantityScale,
    taxIncluded: list.taxIncluded,
    allowDiscount: true,
    requiresApprovalBelowMinimum: true,
    priority: 0,
    sortOrder: 0,
    sourceReference: null,
    internalNotes: null,
    effectiveFrom: start.toISOString(),
    effectiveUntil: iso(list.effectiveUntil)
  }

  if (!isCreatePriceListItemRequest(values)) invalid()

  await references(tx, actor.tenantId, values, true)

  const prior = await tx.priceListItem.findMany({
    where: { tenantId: actor.tenantId, priceListId: list.id, productId: request.productId,
      productVariantId: request.productVariantId, unitId: unit.unitId, unitOwnerKey: unit.unitOwnerKey,
      status: 'ACTIVE', archivedAt: null, minimumQuantityScaled: 0n,
      effectiveFrom: { lte: now }, OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] },
    include, take: 2
  })
  // An exact current registration is a safe replay, not a second row or an implicit price edit.
  if (prior.length === 1) {
    const existing = prior[0]
    if (existing.unitPriceScaled.toString() === request.unitPriceScaled &&
      existing.unitPriceScale === list.unitPriceScale && existing.quantityScale === unit.quantityScale &&
      existing.currencyCode === list.currencyCode && existing.taxIncluded === list.taxIncluded &&
      existing.priority === 0 && existing.minimumAllowedPriceScaled === null &&
      existing.maximumAllowedPriceScaled === null && existing.compareAtPriceScaled === null &&
      existing.allowDiscount && existing.requiresApprovalBelowMinimum && existing.sortOrder === 0 &&
      existing.sourceReference === null && existing.internalNotes === null &&
      iso(existing.effectiveUntil) === iso(list.effectiveUntil)) return toRecord(existing)
  }
  await ensureNoActiveOverlap(tx, actor.tenantId, values)

  const row = await tx.priceListItem.create({
    data: {
      ...valuesData(values, list.currencyCode),
      tenantId: actor.tenantId,
      status: 'ACTIVE',
      activatedAt: now,
      createdById: actor.userId,
      updatedById: actor.userId,
      originDeviceId: actor.deviceId
    },
    include
  })

  await writeEvent(tx, actor, row, 'CREATED')

  return toRecord(row)
}

class PricingItemsService {
  async list(
    context: RpcContext,
    request: PriceListItemListRequest
  ): Promise<PriceListItemListResult> {
    if (!isPriceListItemListRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const parent = await db.priceList.findFirst({
      where: {
        tenantId: principal.tenantId,
        id: request.priceListId
      },
      select: { legalEntityId: true }
    })

    if (!parent) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.VIEW,
      parent.legalEntityId
    )

    const where: Prisma.PriceListItemWhereInput = {
      tenantId: actor.tenantId,
      priceListId: request.priceListId,
      priceList: { legalEntityId: parent.legalEntityId },
      ...(request.productId ? { productId: request.productId } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {})
    }

    const [rows, total] = await db.$transaction([
      db.priceListItem.findMany({
        where,
        include,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.priceListItem.count({ where })
    ])

    return {
      items: rows.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async create(
    context: RpcContext,
    request: CreatePriceListItemRequest
  ): Promise<PriceListItemRecord> {
    if (!isCreatePriceListItemRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const parent = await db.priceList.findFirst({
      where: {
        tenantId: principal.tenantId,
        id: request.priceListId
      },
      select: { legalEntityId: true }
    })

    if (!parent) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.ITEMS_MANAGE,
      parent.legalEntityId
    )

    try {
      return await db.$transaction(async (tx: Tx) => {
        const priceList = await references(tx, actor.tenantId, request, false)
        if (priceList.legalEntityId !== parent.legalEntityId) conflict()

        const row = await tx.priceListItem.create({
          data: {
            ...valuesData(request, priceList.currencyCode),
            tenantId: actor.tenantId,
            status: 'DRAFT',
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          },
          include
        })

        await writeEvent(tx, actor, row, 'CREATED')

        return toRecord(row)
      })
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async register(
    context: RpcContext,
    request: RegisterPriceItemRequest
  ): Promise<PriceListItemRecord> {
    if (!isRegisterPriceItemRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const parent = await db.priceList.findFirst({
      where: {
        tenantId: principal.tenantId,
        id: request.priceListId
      },
      select: { legalEntityId: true }
    })

    if (!parent) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.ITEMS_MANAGE,
      parent.legalEntityId
    )

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const at = new Date()
          const result = await registerProductPricesInTransaction(tx, actor, request, parent.legalEntityId, at)
          return result.primary
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdatePriceListItemRequest
  ): Promise<PriceListItemRecord> {
    if (!isUpdatePriceListItemRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const parent = await db.priceList.findFirst({
      where: {
        tenantId: principal.tenantId,
        id: request.priceListId
      },
      select: { legalEntityId: true }
    })

    if (!parent) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.ITEMS_MANAGE,
      parent.legalEntityId
    )

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await tx.priceListItem.findFirst({
            where: {
              tenantId: actor.tenantId,
              priceListId: request.priceListId,
              id: request.priceListItemId
            },
            include
          })

          if (!current) notFound()
          if (current.version !== request.version) conflict()

          if (current.status === 'ARCHIVED' || current.status === 'SUPERSEDED') invalid()

          const list = await references(tx, actor.tenantId, request, current.status === 'ACTIVE')
          if (list.legalEntityId !== parent.legalEntityId) conflict()

          if (
            current.status !== 'DRAFT' &&
            (current.productId !== request.productId ||
              current.productVariantId !== request.productVariantId ||
              current.unitId !== request.unitId ||
              current.unitOwnerKey !== request.unitOwnerKey ||
              current.quantityScale !== request.quantityScale ||
              current.minimumQuantityScaled !== BigInt(request.minimumQuantityScaled) ||
              current.unitPriceScale !== request.unitPriceScale ||
              current.effectiveFrom.toISOString() !== request.effectiveFrom)
          )
            invalid()

          if (current.status === 'ACTIVE') {
            await ensureNoActiveOverlap(tx, actor.tenantId, request, current.id)
          }

          const changed = await tx.priceListItem.updateMany({
            where: {
              tenantId: actor.tenantId,
              priceListId: list.id,
              id: current.id,
              version: request.version
            },
            data: {
              ...valuesData(request, list.currencyCode),
              updatedById: actor.userId,
              version: { increment: 1 }
            }
          })

          if (changed.count !== 1) conflict()

          const saved = await tx.priceListItem.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: current.id
            },
            include
          })

          if (!saved) notFound()

          await writeEvent(tx, actor, saved, 'PRICE_UPDATED', current)

          return toRecord(saved)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangePriceListItemStatusRequest
  ): Promise<PriceListItemRecord> {
    if (!isChangePriceListItemStatusRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const parent = await db.priceList.findFirst({
      where: {
        tenantId: principal.tenantId,
        id: request.priceListId
      },
      select: { legalEntityId: true }
    })

    if (!parent) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.ITEMS_MANAGE,
      parent.legalEntityId
    )

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await tx.priceListItem.findFirst({
            where: {
              tenantId: actor.tenantId,
              priceListId: request.priceListId,
              id: request.priceListItemId
            },
            include
          })

          if (!current) notFound()
          if (current.version !== request.version) conflict()
          if (!allowed[current.status].includes(request.status)) invalid()
          const list = await tx.priceList.findFirst({
            where: { tenantId: actor.tenantId, id: request.priceListId },
            select: { legalEntityId: true, isSystemProtected: true }
          })
          if (!list || list.legalEntityId !== parent.legalEntityId) conflict()
          if (list.isSystemProtected) invalid()

          if (request.status === 'ACTIVE') {
            const value: PriceListItemValues = {
              priceListId: current.priceListId,
              productId: current.productId,
              productVariantId: current.productVariantId,
              unitId: current.unitId,
              unitOwnerKey: current.unitOwnerKey,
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
              priority: current.priority,
              sortOrder: current.sortOrder,
              sourceReference: current.sourceReference,
              internalNotes: current.internalNotes,
              effectiveFrom: current.effectiveFrom.toISOString(),
              effectiveUntil: iso(current.effectiveUntil)
            }

            await references(tx, actor.tenantId, value, true)
            await ensureNoActiveOverlap(tx, actor.tenantId, value, current.id)
          }

          const now = new Date()

          const update = await tx.priceListItem.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              priceListId: current.priceListId,
              version: request.version
            },
            data: {
              status: request.status,
              updatedById: actor.userId,
              version: { increment: 1 },
              ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
              ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
              ...(request.status === 'SUPERSEDED' ? { supersededAt: now } : {}),
              ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {})
            }
          })

          if (update.count !== 1) conflict()

          const saved = await tx.priceListItem.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: current.id
            },
            include
          })

          if (!saved) notFound()

          await writeEvent(
            tx,
            actor,
            saved,
            request.status === 'ACTIVE'
              ? 'ACTIVATED'
              : request.status === 'SUSPENDED'
                ? 'SUSPENDED'
                : request.status === 'SUPERSEDED'
                  ? 'SUPERSEDED'
                  : 'ARCHIVED',
            current,
            request.reason ?? 'MANUAL',
            nullable(request.reasonDetail ?? null)
          )

          return toRecord(saved)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }
}

/** The caller must authorize the price-list scope and supply its live transaction. */
export async function registerProductPricesInTransaction(
  tx: Tx, actor: PricingActor, request: RegisterPriceItemRequest, legalEntityId: string | null, at: Date
): Promise<RegisteredProductPrices> {
  const primary = await registerPriceItemInTransaction(tx, actor, request, legalEntityId, at)
  const purchaseReference = request.purchaseReference
    ? await registerPriceItemInTransaction(tx, actor, {
        ...request.purchaseReference, productId: request.productId, productVariantId: request.productVariantId
      }, legalEntityId, at, true)
    : null
  return { primary, purchaseReference }
}

export const pricingItemsService = new PricingItemsService()
