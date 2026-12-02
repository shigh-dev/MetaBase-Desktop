// src/main/modules/catalog/catalog.categories.service.ts

import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CatalogRpcErrorCode } from '../../../shared/contracts/rpc'
import type { ProductDeletePreview } from '../../../shared/contracts/products'

import {
  CATALOG_PERMISSIONS,
  normalizeCatalogName,
  isCatalogCategorySourceDescription,
  nextCatalogCode,
  isCatalogCategoryListRequest,
  isCatalogCategoryCreateRequest,
  isCatalogCategoryUpdateRequest,
  isCatalogCategoryDeleteRequest,
  isCatalogCategoryStatusRequest,
  isCatalogIdRequest
} from '../../../shared/contracts/catalog'

import type {
  CatalogCategory,
  CatalogCategoryListRequest,
  CatalogCategoryCreateRequest,
  CatalogCategoryUpdateRequest,
  CatalogCategoryDeleteRequest,
  CatalogCategoryDeleteResult,
  CatalogCategoryDeletePreview,
  CatalogCategoryStatusRequest,
  CatalogIdRequest,
  CatalogListResult
} from '../../../shared/contracts/catalog'

import { authorizeCatalogOperation } from './catalog.permissions'
import { appendCategoryAudit } from './catalog.categories.audit'
import { deleteUnusedProductInTransaction, inspectProductDeletion, productDeletionCapabilities, unusedProductSelection } from '../products/products.deletion.service'
import type { ProductDeletionCapabilities } from '../products/products.deletion.service'

const MAX_CATEGORY_DEPTH = 63

const categoryInclude = {
  _count: {
    select: {
      childCategories: true,
      products: true
    }
  }
} as const

type CategoryRow = Prisma.CategoryGetPayload<{
  include: typeof categoryInclude
}>

type Transaction = Prisma.TransactionClient

function fail(code: CatalogRpcErrorCode): never {
  throw new RpcFault(code)
}

function handleWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      fail('CATALOG_DUPLICATE_VALUE')
    }

    if (error.code === 'P2003') fail('CATALOG_CATEGORY_DELETE_IN_USE')
    if (error.code === 'P2025') fail('CATALOG_VERSION_CONFLICT')
    if (error.code === 'P2028') throw new RpcFault('BUSY')

    if (error.code === 'P2034') {
      fail('CATALOG_CONCURRENT_MODIFICATION')
    }
  }

  throw error
}

function toCategory(value: CategoryRow): CatalogCategory {
  const descriptionNeedsReview = isCatalogCategorySourceDescription(value.description)
  return {
    id: value.id,
    tenantId: value.tenantId,
    parentCategoryId: value.parentCategoryId,
    code: value.code,
    name: value.name,
    slug: value.slug,
    description: descriptionNeedsReview ? null : value.description,
    descriptionNeedsReview,
    status: value.status,
    hierarchyPath: value.hierarchyPath,
    depth: value.depth,
    sortOrder: value.sortOrder,
    isFeatured: value.isFeatured,
    isSystemProtected: value.isSystemProtected,
    iconKey: value.iconKey,
    childCount: value._count.childCategories,
    productCount: value._count.products,
    version: value.version,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString()
  }
}

async function loadCategory(
  db: Transaction,
  tenantId: string,
  id: string
) {
  const category = await db.category.findFirst({
    where: { id, tenantId }
  })

  if (!category) {
    fail('CATALOG_CATEGORY_NOT_FOUND')
  }

  return category
}

async function getAncestorIds(
  db: Transaction,
  tenantId: string,
  parentCategoryId: string | null
): Promise<string[]> {
  const ancestors: string[] = []
  const visited = new Set<string>()

  let currentId = parentCategoryId

  while (currentId !== null) {
    if (
      visited.has(currentId) ||
      ancestors.length >= MAX_CATEGORY_DEPTH
    ) {
      fail('CATALOG_CATEGORY_CYCLE_OR_DEPTH')
    }

    visited.add(currentId)

    const category = await loadCategory(db, tenantId, currentId)

    if (
      category.status !== 'ACTIVE' ||
      category.archivedAt !== null
    ) {
      fail('CATALOG_CATEGORY_PARENT_INACTIVE')
    }

    ancestors.unshift(category.id)
    currentId = category.parentCategoryId
  }

  return ancestors
}

function hierarchyPath(ids: readonly string[], ownId: string): string {
  return `/${[...ids, ownId].join('/')}`
}

async function findCategoryRow(
  tenantId: string,
  id: string
): Promise<CatalogCategory> {
  const db = await connectDatabase()

  const value = await db.category.findFirst({
    where: { id, tenantId },
    include: categoryInclude
  })

  if (!value) {
    fail('CATALOG_CATEGORY_NOT_FOUND')
  }

  return toCategory(value)
}

async function allocateCode(
  db: Transaction,
  tenantId: string
): Promise<string> {
  const rows = await db.category.findMany({
    where: {
      tenantId,
      code: { startsWith: 'CAT-' }
    },
    select: { code: true }
  })

  const deleted = await db.auditEvent.findMany({
    where: { tenantId, actionCode: 'CATALOG_CATEGORY_DELETE', resourceType: 'CATEGORY' },
    select: { resourceCodeSnapshot: true }
  })
  const code = nextCatalogCode([
    ...rows.map((row) => row.code),
    ...deleted.flatMap((row) => row.resourceCodeSnapshot === null ? [] : [row.resourceCodeSnapshot])
  ], 'CAT')

  if (code === null) {
    throw new RpcFault('CONFLICT')
  }

  return code
}

export class CatalogCategoriesService {
  async list(
    context: RpcContext,
    request: CatalogCategoryListRequest
  ): Promise<CatalogListResult<CatalogCategory>> {
    if (!isCatalogCategoryListRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    const db = await connectDatabase()
    const search = request.search?.trim()

    const where: Prisma.CategoryWhereInput = {
      tenantId: actor.tenantId,
      ...(request.status && request.status !== 'ALL'
        ? request.status === 'INACTIVE' ? { status: { in: ['INACTIVE', 'ARCHIVED'] } } : { status: request.status }
        : {}),
      ...(request.parentCategoryId !== undefined
        ? { parentCategoryId: request.parentCategoryId }
        : {}),
      ...(search
        ? {
            OR: [
              {
                code: {
                  contains: search.toUpperCase()
                }
              },
              {
                normalizedName: {
                  contains: normalizeCatalogName(search)
                }
              }
            ]
          }
        : {})
    }

    const [items, total] = await Promise.all([
      db.category.findMany({
        where,
        include: categoryInclude,
        orderBy: [
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.category.count({ where })
    ])

    return {
      items: items.map(toCategory),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: CatalogIdRequest
  ): Promise<CatalogCategory> {
    if (!isCatalogIdRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    return findCategoryRow(actor.tenantId, request.id)
  }

  async create(
    context: RpcContext,
    request: CatalogCategoryCreateRequest
  ): Promise<CatalogCategory> {
    if (!isCatalogCategoryCreateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx) => {
          const code = await allocateCode(tx, actor.tenantId)

          const created = await tx.category.create({
            data: {
              tenantId: actor.tenantId,
              parentCategoryId: null,
              code,
              slug: null,
              name: request.name.trim(),
              normalizedName: normalizeCatalogName(request.name),
              description: request.description?.trim() ?? null,
              status: 'ACTIVE',
              hierarchyPath: null,
              depth: 0,
              sortOrder: 0,
              isFeatured: request.isFeatured,
              isSystemProtected: false,
              iconKey: null,
              createdById: actor.userId,
              updatedById: actor.userId,
              activatedAt: new Date()
            }
          })

          const row = await tx.category.update({
            where: { id: created.id },
            data: { hierarchyPath: hierarchyPath([], created.id) },
            include: categoryInclude
          })

          return toCategory(row)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error) {
      handleWriteError(error)
    }
  }

  async update(context: RpcContext, request: CatalogCategoryUpdateRequest): Promise<CatalogCategory> {
    if (!isCatalogCategoryUpdateRequest(request)) fail('CATALOG_INVALID_REQUEST')
    const actor = await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.CATEGORIES_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const current = await loadCategory(tx, actor.tenantId, request.id)
        if (current.isSystemProtected) fail('CATALOG_CATEGORY_PROTECTED')
        if (current.version !== request.version) fail('CATALOG_VERSION_CONFLICT')
        const name = request.name.trim()
        const description = request.description?.trim() ?? null
        const data = { name, normalizedName: normalizeCatalogName(name), description, isFeatured: request.isFeatured }
        if (current.name !== name || current.description !== description || current.isFeatured !== request.isFeatured) {
          const changed = await tx.category.updateMany({
            where: { id: current.id, tenantId: actor.tenantId, version: request.version, isSystemProtected: false, status: current.status },
            data: { ...data, updatedById: actor.userId, version: { increment: 1 } }
          })
          if (changed.count !== 1) fail('CATALOG_VERSION_CONFLICT')
        }
        const row = await tx.category.findFirst({ where: { id: current.id, tenantId: actor.tenantId }, include: categoryInclude })
        if (!row) fail('CATALOG_CATEGORY_NOT_FOUND')
        if (row.version !== current.version) await appendCategoryAudit(tx, actor, 'UPDATE', current, row)
        return toCategory(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) { handleWriteError(error) }
  }

  private async deletionSnapshot(tx: Transaction, tenantId: string, id: string, capabilities: ProductDeletionCapabilities) {
    const category = await loadCategory(tx, tenantId, id)
    if (category.isSystemProtected) fail('CATALOG_CATEGORY_PROTECTED')
    const child = await tx.category.findFirst({ where: { tenantId, parentCategoryId: id }, select: { id: true } })
    if (child) fail('CATALOG_CATEGORY_DELETE_IN_USE')
    const products = await tx.product.findMany({ where: { tenantId, categoryId: id }, orderBy: { id: 'asc' }, select: unusedProductSelection })
    if (products.length > 0 && !capabilities.manage) fail('CATALOG_CATEGORY_PRODUCT_PERMISSION')
    const previews: ProductDeletePreview[] = []
    for (const row of products) {
      try { previews.push(await inspectProductDeletion(tx, tenantId, row, capabilities)) }
      catch (error) {
        if (error instanceof RpcFault && error.code === 'PRODUCT_DELETE_CONFIGURATION_PERMISSION') fail('CATALOG_CATEGORY_PRODUCT_PERMISSION')
        if (error instanceof RpcFault && (error.code === 'PRODUCT_READ_ONLY' || error.code.startsWith('PRODUCT_DELETE_'))) fail('CATALOG_CATEGORY_PRODUCT_DEPENDENCIES')
        throw error
      }
    }
    const fingerprint = createHash('sha256').update(JSON.stringify([tenantId, category.id, category.version, previews.map(row => [row.productId, row.version, row.fingerprint])])).digest('hex')
    return { category, products: previews, fingerprint }
  }

  async deletePreview(context: RpcContext, request: CatalogIdRequest): Promise<CatalogCategoryDeletePreview> {
    if (!isCatalogIdRequest(request)) fail('CATALOG_INVALID_REQUEST')
    const actor = await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.CATEGORIES_MANAGE)
    const capabilities = await productDeletionCapabilities(context, actor)
    const db = await connectDatabase()
    try {
      const preview = await db.$transaction(async (tx) => {
        const snapshot = await this.deletionSnapshot(tx, actor.tenantId, request.id, capabilities)
        return { productCount: snapshot.products.length, fingerprint: snapshot.fingerprint }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
      return preview
    } catch (error) { handleWriteError(error) }
  }

  async delete(context: RpcContext, request: CatalogCategoryDeleteRequest): Promise<CatalogCategoryDeleteResult> {
    if (!isCatalogCategoryDeleteRequest(request)) fail('CATALOG_INVALID_REQUEST')
    const actor = await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.CATEGORIES_MANAGE)
    const capabilities = await productDeletionCapabilities(context, actor)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const { category: current, products, fingerprint } = await this.deletionSnapshot(tx, actor.tenantId, request.id, capabilities)
        if (current.version !== request.version) fail('CATALOG_VERSION_CONFLICT')
        if (products.length !== request.productCount || fingerprint !== request.fingerprint) fail('CATALOG_CATEGORY_DELETE_CHANGED')
        for (const product of products) {
          try {
            await deleteUnusedProductInTransaction(tx, actor, product.productId, product.version, capabilities, product.fingerprint)
          } catch (error) {
            if (error instanceof RpcFault) {
              if (error.code === 'PRODUCT_DELETE_CONFIGURATION_PERMISSION') fail('CATALOG_CATEGORY_PRODUCT_PERMISSION')
              if (error.code === 'PRODUCT_READ_ONLY' || error.code === 'PRODUCT_DEPENDENCIES_EXIST' || (error.code.startsWith('PRODUCT_DELETE_') && error.code !== 'PRODUCT_DELETE_CHANGED')) fail('CATALOG_CATEGORY_PRODUCT_DEPENDENCIES')
              if (error.code === 'PRODUCT_NOT_FOUND' || error.code === 'PRODUCT_VERSION_CONFLICT' || error.code === 'PRODUCT_DELETE_CHANGED') fail('CATALOG_CATEGORY_DELETE_CHANGED')
            }
            throw error
          }
        }
        const deleted = await tx.category.deleteMany({ where: { tenantId: actor.tenantId, id: current.id, version: request.version, status: current.status, isSystemProtected: false } })
        if (deleted.count !== 1) fail('CATALOG_VERSION_CONFLICT')
        await appendCategoryAudit(tx, actor, 'DELETE', current, null, products.map((row) => row.productId))
        return { id: current.id, version: current.version, deleted: true, deletedProductCount: products.length }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 15000 })
    } catch (error) { handleWriteError(error) }
  }

  async changeStatus(
    context: RpcContext,
    request: CatalogCategoryStatusRequest
  ): Promise<CatalogCategory> {
    if (!isCatalogCategoryStatusRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx) => {
          const current = await loadCategory(
            tx,
            actor.tenantId,
            request.id
          )

          if (current.isSystemProtected) fail('CATALOG_CATEGORY_PROTECTED')
          if (current.version !== request.version) fail('CATALOG_VERSION_CONFLICT')

          if (current.status === request.status) {
            const row = await tx.category.findFirst({
              where: { id: current.id, tenantId: actor.tenantId },
              include: categoryInclude
            })
            if (!row) fail('CATALOG_CATEGORY_NOT_FOUND')
            return toCategory(row)
          }

          if (request.status === 'ACTIVE') {
            await getAncestorIds(
              tx,
              actor.tenantId,
              current.parentCategoryId
            )
          } else {
            const child = await tx.category.findFirst({
              where: {
                tenantId: actor.tenantId,
                parentCategoryId: current.id,
                status: 'ACTIVE'
              },
              select: { id: true }
            })
            if (child) fail('CATALOG_CATEGORY_IN_USE')

            const product = await tx.product.findFirst({
              where: {
                tenantId: actor.tenantId,
                categoryId: current.id,
                status: { not: 'ARCHIVED' }
              },
              select: { id: true }
            })

            if (product) {
              fail('CATALOG_CATEGORY_IN_USE')
            }
          }

          const now = new Date()

          const updated = await tx.category.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version,
              isSystemProtected: false,
              status: current.status
            },
            data: {
              status: request.status,
              activatedAt:
                request.status === 'ACTIVE' ? now : current.activatedAt,
              deactivatedAt:
                request.status === 'INACTIVE' ? now : current.deactivatedAt,
              archivedAt: null,
              updatedById: actor.userId,
              version: { increment: 1 }
            }
          })

          if (updated.count !== 1) {
            fail('CATALOG_VERSION_CONFLICT')
          }

          const row = await tx.category.findFirst({
            where: { id: current.id, tenantId: actor.tenantId },
            include: categoryInclude
          })
          if (!row) fail('CATALOG_CATEGORY_NOT_FOUND')
          await appendCategoryAudit(tx, actor, 'STATUS', current, row)
          return toCategory(row)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error) {
      handleWriteError(error)
    }
  }
}

export const catalogCategoriesService = new CatalogCategoriesService()
