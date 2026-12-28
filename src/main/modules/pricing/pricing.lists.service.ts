// src/main/modules/pricing/pricing.lists.service.ts
import { isCurrencyMinorUnits } from '../../../shared/contracts/money'

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isChangePriceListStatusRequest,
  isCreatePriceListRequest,
  isDeletePriceListRequest,
  normalizeCustomPriceListType,
  isPriceListIdRequest,
  isPriceListListRequest,
  isUpdatePriceListRequest
} from '../../../shared/contracts/pricing'

import type {
  ChangePriceListStatusRequest,
  CreatePriceListRequest,
  DeletePriceListRequest,
  DeletePriceListResult,
  PriceListIdRequest,
  PriceListListRequest,
  PriceListListResult,
  PriceListRecord,
  PriceListStatus,
  PriceListValues,
  UpdatePriceListRequest
} from '../../../shared/contracts/pricing'

import {
  isRegisterPriceListRequest,
  registrationValues,
  nextPriceListCode
} from '../../../shared/contracts/price-list-registration'

import type { RegisterPriceListRequest } from '../../../shared/contracts/price-list-registration'

import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

type Tx = Prisma.TransactionClient

const detailInclude = {
  _count: {
    select: { items: true }
  }
} as const satisfies Prisma.PriceListInclude

type ListRow = Prisma.PriceListGetPayload<{
  include: typeof detailInclude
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

function textOrNull(value: string | null): string | null {
  return value === null ? null : value.trim() || null
}

function asIso(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

function asDate(value: string | null): Date | null {
  return value ? new Date(value) : null
}

function toRecord(row: ListRow): PriceListRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    currencyCode: row.currencyCode,
    code: row.code,
    name: row.name,
    description: row.description,
    type: row.type,
    customTypeName: row.customTypeName,
    status: row.status,
    customerGroupKey: row.customerGroupKey,
    contractReference: row.contractReference,
    isDefault: row.isDefault,
    isSystemProtected: row.isSystemProtected,
    taxIncluded: row.taxIncluded,
    priority: row.priority,
    unitPriceScale: row.unitPriceScale,
    roundingMode: row.roundingMode,
    effectiveFrom: asIso(row.effectiveFrom),
    effectiveUntil: asIso(row.effectiveUntil),
    activatedAt: asIso(row.activatedAt),
    suspendedAt: asIso(row.suspendedAt),
    expiredAt: asIso(row.expiredAt),
    archivedAt: asIso(row.archivedAt),
    itemCount: row._count.items,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function normalized(values: PriceListValues): PriceListValues {
  return {
    ...values,
    code: values.code.trim(),
    name: values.name.trim(),
    customTypeName: values.type === 'OTHER' && values.customTypeName
      ? normalizeCustomPriceListType(values.customTypeName) : null,
    description: textOrNull(values.description),
    customerGroupKey: textOrNull(values.customerGroupKey),
    contractReference: textOrNull(values.contractReference)
  }
}

function writeValues(values: PriceListValues) {
  return {
    code: values.code,
    name: values.name,
    description: values.description,
    legalEntityId: values.legalEntityId,
    currencyCode: values.currencyCode,
    type: values.type,
    customTypeName: values.customTypeName ?? null,
    customerGroupKey: values.customerGroupKey,
    contractReference: values.contractReference,
    isDefault: values.isDefault,
    taxIncluded: values.taxIncluded,
    priority: values.priority,
    unitPriceScale: values.unitPriceScale,
    roundingMode: values.roundingMode,
    effectiveFrom: asDate(values.effectiveFrom),
    effectiveUntil: asDate(values.effectiveUntil)
  }
}

function overlaps(
  firstStart: Date | null,
  firstEnd: Date | null,
  secondStart: Date | null,
  secondEnd: Date | null
): boolean {
  const a = firstStart?.getTime() ?? -Infinity
  const b = firstEnd?.getTime() ?? Infinity
  const c = secondStart?.getTime() ?? -Infinity
  const d = secondEnd?.getTime() ?? Infinity

  return a < d && c < b
}

async function validateReferences(
  tx: Tx,
  tenantId: string,
  values: Pick<PriceListValues, 'currencyCode' | 'legalEntityId'>
): Promise<void> {
  const currency = await tx.currency.findUnique({
    where: {
      code: values.currencyCode
    },
    select: {
      status: true,
      minorUnits: true
    }
  })

  if (!currency || currency.status !== 'ACTIVE' || !isCurrencyMinorUnits(currency.minorUnits)) invalid()

  if (values.legalEntityId !== null) {
    const legalEntity = await tx.legalEntity.findFirst({
      where: {
        id: values.legalEntityId,
        tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: {
        id: true
      }
    })

    if (!legalEntity) invalid()
  }
}

async function ensureAvailableDefault(
  tx: Tx,
  tenantId: string,
  values: Pick<PriceListValues, 'isDefault' | 'legalEntityId' | 'currencyCode' | 'type'> & {
    readonly effectiveFrom: string | Date | null
    readonly effectiveUntil: string | Date | null
  },
  excludeId?: string
): Promise<void> {
  if (!values.isDefault) return

  const others = await tx.priceList.findMany({
    where: {
      tenantId,
      legalEntityId: values.legalEntityId,
      currencyCode: values.currencyCode,
      type: values.type,
      isDefault: true,
      status: 'ACTIVE',

      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: {
      effectiveFrom: true,
      effectiveUntil: true
    }
  })

  const from =
    values.effectiveFrom instanceof Date ? values.effectiveFrom : asDate(values.effectiveFrom)

  const until =
    values.effectiveUntil instanceof Date ? values.effectiveUntil : asDate(values.effectiveUntil)

  if (others.some((other) => overlaps(from, until, other.effectiveFrom, other.effectiveUntil)))
    invalid()
}

function identityChanged(current: ListRow, next: PriceListValues): boolean {
  return (
    current.code !== next.code ||
    current.legalEntityId !== next.legalEntityId ||
    current.customerGroupKey !== next.customerGroupKey ||
    current.contractReference !== next.contractReference ||
    current.taxIncluded !== next.taxIncluded ||
    current.unitPriceScale !== next.unitPriceScale ||
    current.roundingMode !== next.roundingMode ||
    asIso(current.effectiveFrom) !== next.effectiveFrom
  )
}

function guardLivePeriod(status: PriceListStatus, until: string | null): void {
  if (status === 'ACTIVE' && until !== null && Date.parse(until) <= Date.now()) invalid()
}

const ALLOWED: Record<PriceListStatus, readonly PriceListStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'ARCHIVED'],
  EXPIRED: ['ARCHIVED'],
  ARCHIVED: []
}

function mapWriteFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') notFound()

    if (error.code === 'P2034') {
      throw new RpcFault('BUSY')
    }
  }

  throw error
}

async function clearListPrices(tx: Tx, row: ListRow): Promise<number> {
  const tenantId = row.tenantId
  const itemWhere = { tenantId, priceListId: row.id }
  const branchWhere: Prisma.BranchPriceWhereInput = {
    tenantId, sourcePriceListItem: { is: itemWhere }
  }
  await tx.priceChange.deleteMany({
    where: { tenantId, OR: [
      { priceListItem: { is: itemWhere } },
      { branchPrice: { is: branchWhere } }
    ] }
  })
  await tx.branchPrice.deleteMany({ where: branchWhere })
  const deleted = await tx.priceListItem.deleteMany({ where: itemWhere })
  if (deleted.count !== row._count.items) conflict()
  return deleted.count
}

export class PricingListsService {
  async customTypes(context: RpcContext): Promise<string[]> {
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.VIEW)
    const db = await connectDatabase()
    const rows = await db.priceList.groupBy({
      by: ['customTypeName'],
      where: { tenantId: actor.tenantId, type: 'OTHER', customTypeName: { not: null } },
      orderBy: { customTypeName: 'asc' },
      take: 200
    })
    return rows.flatMap(row => row.customTypeName ? [row.customTypeName] : [])
  }

  async delete(context: RpcContext, request: DeletePriceListRequest): Promise<DeletePriceListResult> {
    if (!isDeletePriceListRequest(request)) invalid()
    const principal = context.principal
    if (principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const existing = await db.priceList.findFirst({
      where: { id: request.priceListId, tenantId: principal.tenantId },
      select: { legalEntityId: true }
    })
    if (!existing) notFound()
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.LISTS_MANAGE, null)
    try {
      return await db.$transaction(async (tx: Tx) => {
        const row = await tx.priceList.findFirst({
          where: { tenantId: actor.tenantId, id: request.priceListId },
          include: detailInclude
        })
        if (!row) notFound()
        if (row.isSystemProtected) invalid()
        if (row.version !== request.version || row.legalEntityId !== existing.legalEntityId ||
            row._count.items !== request.itemCount) conflict()
        const deletedItemCount = await clearListPrices(tx, row)
        const removed = await tx.priceList.deleteMany({
          where: { tenantId: actor.tenantId, id: row.id, version: row.version, isSystemProtected: false }
        })
        if (removed.count !== 1) conflict()
        return { priceListId: row.id, tenantId: actor.tenantId, deleted: true as const, deletedItemCount }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async list(context: RpcContext, request: PriceListListRequest): Promise<PriceListListResult> {
    if (!isPriceListListRequest(request)) invalid()

    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.VIEW)

    const search = request.search?.trim() ?? ''

    const where: Prisma.PriceListWhereInput = {
      tenantId: actor.tenantId,

      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),

      ...(request.type && request.type !== 'ALL' ? { type: request.type } : {}),

      ...(request.currencyCode ? { currencyCode: request.currencyCode } : {}),

      ...(request.legalEntityId !== undefined ? { legalEntityId: request.legalEntityId } : {}),

      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { name: { contains: search } },
              { customTypeName: { contains: search } },
              { description: { contains: search } },
              { customerGroupKey: { contains: search } },
              { contractReference: { contains: search } }
            ]
          }
        : {})
    }

    const db = await connectDatabase()

    const [items, total] = await db.$transaction([
      db.priceList.findMany({
        where,
        include: detailInclude,

        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],

        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.priceList.count({ where })
    ])

    return {
      items: items.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(context: RpcContext, request: PriceListIdRequest): Promise<PriceListRecord | null> {
    if (!isPriceListIdRequest(request)) invalid()

    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.VIEW)

    const db = await connectDatabase()

    const record = await db.priceList.findFirst({
      where: {
        id: request.priceListId,
        tenantId: actor.tenantId
      },
      include: detailInclude
    })

    return record ? toRecord(record) : null
  }

  async create(context: RpcContext, request: CreatePriceListRequest): Promise<PriceListRecord> {
    if (!isCreatePriceListRequest(request)) invalid()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.LISTS_MANAGE,
      request.legalEntityId
    )

    const values = normalized(request)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          await validateReferences(tx, actor.tenantId, values)

          const record = await tx.priceList.create({
            data: {
              ...writeValues(values),
              tenantId: actor.tenantId,
              status: 'DRAFT',
              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },
            include: detailInclude
          })

          return toRecord(record)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async register(context: RpcContext, request: RegisterPriceListRequest): Promise<PriceListRecord> {
    if (!isRegisterPriceListRequest(request)) invalid()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.LISTS_MANAGE,
      request.legalEntityId
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const codes = await tx.$queryRaw<{ code: string }[]>`
            SELECT "code" FROM "PriceList"
            WHERE "tenantId" = ${actor.tenantId}
              AND substr("code", 1, 3) = 'PL-'
              AND length("code") BETWEEN 4 AND 40
              AND instr("code", char(0)) = 0
              AND substr("code", 4) NOT GLOB '*[^0-9]*'
            ORDER BY length(ltrim(substr("code", 4), '0')) DESC,
              ltrim(substr("code", 4), '0') COLLATE BINARY DESC
            LIMIT 1
          `
          const code = nextPriceListCode(codes.map(row => row.code))

          if (code === null) conflict()

          const values = normalized(registrationValues(request, code))

          if (!isCreatePriceListRequest(values)) invalid()

          await validateReferences(tx, actor.tenantId, values)

          await ensureAvailableDefault(tx, actor.tenantId, values)

          const record = await tx.priceList.create({
            data: {
              ...writeValues(values),
              tenantId: actor.tenantId,
              status: 'ACTIVE',
              activatedAt: new Date(),
              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },
            include: detailInclude
          })

          return toRecord(record)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapWriteFailure(error)
    }
  }

  async update(context: RpcContext, request: UpdatePriceListRequest): Promise<PriceListRecord> {
    if (!isUpdatePriceListRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const existing = await db.priceList.findFirst({
      where: {
        id: request.priceListId,
        tenantId: principal.tenantId
      },
      select: {
        legalEntityId: true,
        currencyCode: true,
        version: true
      }
    })

    if (!existing) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.LISTS_MANAGE,
      existing.legalEntityId
    )

    if (existing.currencyCode !== request.currencyCode) {
      await authorizePricingOperation(context, PRICING_PERMISSIONS.LISTS_MANAGE, null)
    }
    if (existing.legalEntityId !== request.legalEntityId) {
      await authorizePricingOperation(
        context,
        PRICING_PERMISSIONS.LISTS_MANAGE,
        request.legalEntityId
      )
    }

    const values = normalized(request)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await tx.priceList.findFirst({
            where: {
              id: request.priceListId,
              tenantId: actor.tenantId
            },
            include: detailInclude
          })

          if (!current) notFound()

          if (current.version !== request.version || current.version !== existing.version ||
              current.legalEntityId !== existing.legalEntityId || current.currencyCode !== existing.currencyCode) {
            conflict()
          }

          if (
            current.isSystemProtected ||
            current.status === 'ARCHIVED' ||
            current.status === 'EXPIRED'
          )
            invalid()

          if (
            (current.status !== 'DRAFT' || current._count.items > 0) &&
            identityChanged(current, values)
          )
            invalid()

          guardLivePeriod(current.status, values.effectiveUntil)

          await validateReferences(tx, actor.tenantId, values)

          if (current.status === 'ACTIVE') {
            await ensureAvailableDefault(tx, actor.tenantId, values, current.id)
          }

          if (current.currencyCode !== values.currencyCode) {
            if (current._count.items > 0 && request.resetCurrencyItemCount !== current._count.items) conflict()
            if (request.resetCurrencyItemCount !== undefined && request.resetCurrencyItemCount !== current._count.items) conflict()
            if (current._count.items > 0) await clearListPrices(tx, current)
          }

          const result = await tx.priceList.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: current.version
            },

            data: {
              ...writeValues(values),
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (result.count !== 1) conflict()

          const updated = await tx.priceList.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: current.id
            },
            include: detailInclude
          })

          if (!updated) notFound()

          return toRecord(updated)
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
    request: ChangePriceListStatusRequest
  ): Promise<PriceListRecord> {
    if (!isChangePriceListStatusRequest(request)) invalid()

    const principal = context.principal

    if (principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const existing = await db.priceList.findFirst({
      where: {
        id: request.priceListId,
        tenantId: principal.tenantId
      },
      select: {
        legalEntityId: true
      }
    })

    if (!existing) notFound()

    const actor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.LISTS_MANAGE,
      existing.legalEntityId
    )

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await tx.priceList.findFirst({
            where: {
              id: request.priceListId,
              tenantId: actor.tenantId
            },
            include: detailInclude
          })

          if (!current) notFound()

          if (current.version !== request.version) {
            conflict()
          }

          if (current.isSystemProtected || !ALLOWED[current.status].includes(request.status))
            invalid()

          const now = new Date()

          if (request.status === 'ACTIVE') {
            await validateReferences(tx, actor.tenantId, current)

            guardLivePeriod('ACTIVE', asIso(current.effectiveUntil))

            await ensureAvailableDefault(tx, actor.tenantId, current, current.id)
          }

          if (request.status === 'ARCHIVED') {
            const openItems = await tx.priceListItem.count({
              where: {
                tenantId: actor.tenantId,
                priceListId: current.id,
                status: {
                  not: 'ARCHIVED'
                }
              }
            })

            if (openItems > 0) invalid()
          }

          const changed = await tx.priceList.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: current.version
            },

            data: {
              status: request.status,

              statusReasonCode: textOrNull(request.reasonCode ?? null),

              ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),

              ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),

              ...(request.status === 'EXPIRED' ? { expiredAt: now } : {}),

              ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {}),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (changed.count !== 1) conflict()

          const updated = await tx.priceList.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: current.id
            },
            include: detailInclude
          })

          if (!updated) notFound()

          return toRecord(updated)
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

export const pricingListsService = new PricingListsService()
