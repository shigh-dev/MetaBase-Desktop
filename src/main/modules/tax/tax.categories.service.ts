// src/main/modules/tax/tax.categories.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import type {
  TaxCategoryListRequest,
  TaxCategoryListResult,
  TaxCategoryIdRequest,
  CreateTaxCategoryRequest,
  UpdateTaxCategoryRequest,
  ChangeTaxCategoryStatusRequest,
  TaxCategoryRecord,
  TaxCategoryStatus,
  TaxCategoryValues
} from '../../../shared/contracts/tax'

import {
  isTaxCategoryListRequest,
  isTaxCategoryIdRequest,
  isCreateTaxCategoryRequest,
  isUpdateTaxCategoryRequest,
  isChangeTaxCategoryStatusRequest
} from '../../../shared/contracts/tax'

import {
  isRegisterTaxCategoryRequest,
  nextTaxCategoryCode,
  taxCategoryValues
} from '../../../shared/contracts/tax-entry'

import type { RegisterTaxCategoryRequest } from '../../../shared/contracts/tax-entry'
import { authorizeTaxOperation, TAX_PERMISSIONS } from './tax.permissions'

type Tx = Prisma.TransactionClient

const detailInclude = {
  _count: {
    select: { products: true, taxRules: true, exemptions: true }
  }
} as const satisfies Prisma.TaxCategoryInclude

type CategoryRow = Prisma.TaxCategoryGetPayload<{
  include: typeof detailInclude
}>

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function missing(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function dateIso(value: Date | null): string | null {
  return value === null ? null : value.toISOString()
}

function toRecord(row: CategoryRow): TaxCategoryRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    code: row.code,
    name: row.name,
    description: row.description,
    classificationCode: row.classificationCode,
    classificationSystem: row.classificationSystem,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    status: row.status,
    isSystemProtected: row.isSystemProtected,
    version: row.version,
    productCount: row._count.products,
    ruleCount: row._count.taxRules,
    exemptionCount: row._count.exemptions,
    activatedAt: dateIso(row.activatedAt),
    deactivatedAt: dateIso(row.deactivatedAt),
    archivedAt: dateIso(row.archivedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function textOrNull(value: string | null): string | null {
  return value === null ? null : value.trim() || null
}

function valuesOf(request: TaxCategoryValues) {
  return {
    code: request.code,
    name: request.name.trim(),
    description: textOrNull(request.description),
    classificationCode: textOrNull(request.classificationCode),
    classificationSystem: textOrNull(request.classificationSystem),
    isDefault: request.isDefault,
    sortOrder: request.sortOrder
  }
}

function handlePrismaError(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)) {
      conflict()
    }
  }

  throw error
}

async function releaseOtherDefault(
  tx: Tx,
  tenantId: string,
  keepId: string | null,
  userId: string
): Promise<void> {
  const existing = await tx.taxCategory.findMany({
    where: {
      tenantId,
      isDefault: true,
      status: 'ACTIVE',
      ...(keepId ? { id: { not: keepId } } : {})
    },
    select: { id: true, isSystemProtected: true }
  })

  if (existing.some(row => row.isSystemProtected)) conflict()
  if (existing.length === 0) return

  const changed = await tx.taxCategory.updateMany({
    where: {
      tenantId,
      id: { in: existing.map(row => row.id) },
      status: 'ACTIVE',
      isDefault: true,
      isSystemProtected: false
    },
    data: {
      isDefault: false,
      updatedById: userId,
      version: { increment: 1 }
    }
  })

  if (changed.count !== existing.length) conflict()
}

async function requireCategory(
  tx: Tx,
  tenantId: string,
  categoryId: string
): Promise<CategoryRow> {
  const found = await tx.taxCategory.findFirst({
    where: { tenantId, id: categoryId },
    include: detailInclude
  })

  if (!found) missing()

  return found
}

async function allocateCode(tx: Tx, tenantId: string): Promise<string> {
  const rows = await tx.taxCategory.findMany({
    where: {
      tenantId,
      code: { startsWith: 'TXC-' }
    },
    select: { code: true }
  })

  const code = nextTaxCategoryCode(rows.map(row => row.code))

  if (code === null) conflict()

  return code
}

export class TaxCategoriesService {
  async list(
    context: RpcContext,
    request: TaxCategoryListRequest
  ): Promise<TaxCategoryListResult> {
    if (!isTaxCategoryListRequest(request)) invalid()

    const actor = await authorizeTaxOperation(
      context, TAX_PERMISSIONS.CATEGORIES_VIEW
    )

    const db = await connectDatabase()
    const term = request.search?.trim()

    const where: Prisma.TaxCategoryWhereInput = {
      tenantId: actor.tenantId,
      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {}),
      ...(term ? {
        OR: [
          { code: { contains: term } },
          { name: { contains: term } },
          { classificationCode: { contains: term } }
        ]
      } : {})
    }

    const [total, rows] = await db.$transaction([
      db.taxCategory.count({ where }),
      db.taxCategory.findMany({
        where,
        orderBy: [
          { isDefault: 'desc' },
          { sortOrder: 'asc' },
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize,
        include: detailInclude
      })
    ])

    return {
      page: request.page,
      pageSize: request.pageSize,
      total,
      items: rows.map(toRecord)
    }
  }

  async get(
    context: RpcContext,
    request: TaxCategoryIdRequest
  ): Promise<TaxCategoryRecord | null> {
    if (!isTaxCategoryIdRequest(request)) invalid()

    const actor = await authorizeTaxOperation(
      context, TAX_PERMISSIONS.CATEGORIES_VIEW
    )

    const db = await connectDatabase()

    const row = await db.taxCategory.findFirst({
      where: { tenantId: actor.tenantId, id: request.categoryId },
      include: detailInclude
    })

    return row ? toRecord(row) : null
  }

  async create(
    context: RpcContext,
    request: CreateTaxCategoryRequest
  ): Promise<TaxCategoryRecord> {
    if (!isCreateTaxCategoryRequest(request)) invalid()

    return this.createRecord(context, () => request)
  }

  async register(
    context: RpcContext,
    request: RegisterTaxCategoryRequest
  ): Promise<TaxCategoryRecord> {
    if (!isRegisterTaxCategoryRequest(request)) invalid()

    return this.createRecord(context, async (tx, tenantId) =>
      taxCategoryValues(request, await allocateCode(tx, tenantId))
    )
  }

  private async createRecord(
    context: RpcContext,
    makeValues: (
      tx: Tx,
      tenantId: string
    ) => TaxCategoryValues | Promise<TaxCategoryValues>
  ): Promise<TaxCategoryRecord> {
    const actor = await authorizeTaxOperation(
      context, TAX_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const request = await makeValues(tx, actor.tenantId)

        if (!isCreateTaxCategoryRequest(request)) invalid()

        if (request.isDefault) {
          await releaseOtherDefault(
            tx, actor.tenantId, null, actor.userId
          )
        }

        const row = await tx.taxCategory.create({
          data: {
            ...valuesOf(request),
            tenantId: actor.tenantId,
            status: 'ACTIVE',
            isSystemProtected: false,
            activatedAt: new Date(),
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          },
          include: detailInclude
        })

        return toRecord(row)
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handlePrismaError(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateTaxCategoryRequest
  ): Promise<TaxCategoryRecord> {
    if (!isUpdateTaxCategoryRequest(request)) invalid()

    const actor = await authorizeTaxOperation(
      context, TAX_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const previous = await requireCategory(
          tx, actor.tenantId, request.categoryId
        )

        if (
          previous.version !== request.version ||
          previous.status === 'ARCHIVED' ||
          previous.isSystemProtected ||
          (request.isDefault && previous.status !== 'ACTIVE')
        ) conflict()

        if (
          previous.code !== request.code &&
          (
            previous._count.products > 0 ||
            previous._count.taxRules > 0 ||
            previous._count.exemptions > 0
          )
        ) conflict()

        if (request.isDefault) {
          await releaseOtherDefault(
            tx, actor.tenantId, request.categoryId, actor.userId
          )
        }

        const result = await tx.taxCategory.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: request.categoryId,
            version: request.version,
            isSystemProtected: false,
            status: { not: 'ARCHIVED' }
          },
          data: {
            ...valuesOf(request),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })

        if (result.count !== 1) conflict()

        return toRecord(
          await requireCategory(tx, actor.tenantId, request.categoryId)
        )
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handlePrismaError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeTaxCategoryStatusRequest
  ): Promise<TaxCategoryRecord> {
    if (!isChangeTaxCategoryStatusRequest(request)) invalid()

    const actor = await authorizeTaxOperation(
      context, TAX_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const previous = await requireCategory(
          tx, actor.tenantId, request.categoryId
        )

        if (
          previous.version !== request.version ||
          previous.isSystemProtected ||
          previous.status === 'ARCHIVED'
        ) conflict()

        const allowed: Record<
          Exclude<TaxCategoryStatus, 'ARCHIVED'>,
          readonly TaxCategoryStatus[]
        > = {
          ACTIVE: ['INACTIVE', 'ARCHIVED'],
          INACTIVE: ['ACTIVE', 'ARCHIVED']
        }

        if (!allowed[previous.status].includes(request.status)) conflict()

        if (
          request.status !== 'ACTIVE' &&
          (
            previous._count.products > 0 ||
            previous._count.taxRules > 0 ||
            previous._count.exemptions > 0
          )
        ) conflict()

        const now = new Date()

        const result = await tx.taxCategory.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: request.categoryId,
            version: request.version,
            status: previous.status,
            isSystemProtected: false
          },
          data: {
            status: request.status,
            isDefault: request.status === 'ACTIVE' ? previous.isDefault : false,
            activatedAt: request.status === 'ACTIVE' ? now : previous.activatedAt,
            deactivatedAt: request.status === 'INACTIVE' ? now : previous.deactivatedAt,
            archivedAt: request.status === 'ARCHIVED' ? now : previous.archivedAt,
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })

        if (result.count !== 1) conflict()

        return toRecord(
          await requireCategory(tx, actor.tenantId, request.categoryId)
        )
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handlePrismaError(error)
    }
  }
}

export const taxCategoriesService = new TaxCategoriesService()