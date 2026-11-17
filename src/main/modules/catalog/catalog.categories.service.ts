// src/main/modules/catalog/catalog.categories.service.ts

import {
  Prisma
} from '../../../../generated/prisma/client'

import { connectDatabase } from '../../database/client'

import type {
  RpcContext
} from '../../platform/ipc/rpc-router'

import {
  CATALOG_PERMISSIONS,
  normalizeCatalogName,
  isCatalogCategoryListRequest,
  isCatalogCategoryCreateRequest,
  isCatalogCategoryUpdateRequest,
  isCatalogStatusRequest,
  isCatalogIdRequest
} from '../../../shared/contracts/catalog'

import type {
  CatalogCategory,
  CatalogCategoryListRequest,
  CatalogCategoryCreateRequest,
  CatalogCategoryUpdateRequest,
  CatalogStatusRequest,
  CatalogIdRequest,
  CatalogListResult
} from '../../../shared/contracts/catalog'

import {
  authorizeCatalogOperation
} from './catalog.permissions'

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

function fail(code: string): never {
  throw new Error(code)
}

function handleWriteError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === 'P2002') {
      fail('CATALOG_DUPLICATE_VALUE')
    }

    if (error.code === 'P2034') {
      fail('CATALOG_CONCURRENT_MODIFICATION')
    }
  }

  throw error
}

function toCategory(
  value: CategoryRow
): CatalogCategory {
  return {
    id: value.id,
    tenantId: value.tenantId,
    parentCategoryId: value.parentCategoryId,
    code: value.code,
    name: value.name,
    slug: value.slug,
    description: value.description,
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
    where: {
      id,
      tenantId
    }
  })

  if (!category) {
    fail('CATALOG_CATEGORY_NOT_FOUND')
  }

  return category
}

async function getAncestorIds(
  db: Transaction,
  tenantId: string,
  parentCategoryId: string | null,
  movingCategoryId?: string
): Promise<string[]> {
  const ancestors: string[] = []
  const visited = new Set<string>()

  let currentId = parentCategoryId

  while (currentId !== null) {
    if (
      visited.has(currentId) ||
      currentId === movingCategoryId ||
      ancestors.length >= MAX_CATEGORY_DEPTH
    ) {
      fail('CATALOG_CATEGORY_CYCLE_OR_DEPTH')
    }

    visited.add(currentId)

    const category = await loadCategory(
      db,
      tenantId,
      currentId
    )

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

function hierarchyPath(
  ids: readonly string[],
  ownId: string
): string {
  return `/${[...ids, ownId].join('/')}`
}

async function findCategoryRow(
  tenantId: string,
  id: string
): Promise<CatalogCategory> {
  const db = await connectDatabase()

  const value = await db.category.findFirst({
    where: {
      id,
      tenantId
    },
    include: categoryInclude
  })

  if (!value) {
    fail('CATALOG_CATEGORY_NOT_FOUND')
  }

  return toCategory(value)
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
      ...(request.status &&
      request.status !== 'ALL'
        ? { status: request.status }
        : {}),
      ...(request.parentCategoryId !== undefined
        ? {
            parentCategoryId:
              request.parentCategoryId
          }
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

    const skip =
      (request.page - 1) * request.pageSize

    const [items, total] = await Promise.all([
      db.category.findMany({
        where,
        include: categoryInclude,
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip,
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

    return findCategoryRow(
      actor.tenantId,
      request.id
    )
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
      const id = await db.$transaction(
        async (tx) => {
          const ancestors = await getAncestorIds(
            tx,
            actor.tenantId,
            request.parentCategoryId
          )

          if (ancestors.length > MAX_CATEGORY_DEPTH) {
            fail('CATALOG_CATEGORY_DEPTH_EXCEEDED')
          }

          const created = await tx.category.create({
            data: {
              tenantId: actor.tenantId,
              parentCategoryId:
                request.parentCategoryId,
              code: request.code,
              slug: request.slug,
              name: request.name.trim(),
              normalizedName:
                normalizeCatalogName(request.name),
              description:
                request.description?.trim() ?? null,
              status: 'ACTIVE',
              hierarchyPath: null,
              depth: ancestors.length,
              sortOrder: request.sortOrder,
              isFeatured: request.isFeatured,
              isSystemProtected: false,
              iconKey: request.iconKey,
              createdById: actor.userId,
              updatedById: actor.userId,
              activatedAt: new Date()
            }
          })

          await tx.category.update({
            where: {
              id: created.id
            },
            data: {
              hierarchyPath: hierarchyPath(
                ancestors,
                created.id
              )
            }
          })

          return created.id
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findCategoryRow(actor.tenantId, id)
    } catch (error) {
      handleWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: CatalogCategoryUpdateRequest
  ): Promise<CatalogCategory> {
    if (!isCatalogCategoryUpdateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          const current = await loadCategory(
            tx,
            actor.tenantId,
            request.id
          )

          if (
            current.version !== request.version ||
            current.isSystemProtected ||
            current.status === 'ARCHIVED'
          ) {
            fail('CATALOG_CATEGORY_LOCKED_OR_CONFLICT')
          }

          const ancestors = await getAncestorIds(
            tx,
            actor.tenantId,
            request.parentCategoryId,
            current.id
          )

          const newDepth = ancestors.length

          const newPath = hierarchyPath(
            ancestors,
            current.id
          )

          const parentChanged =
            current.parentCategoryId !==
            request.parentCategoryId

          if (
            parentChanged &&
            newDepth > MAX_CATEGORY_DEPTH
          ) {
            fail('CATALOG_CATEGORY_DEPTH_EXCEEDED')
          }

          const updated = await tx.category.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              version: request.version,
              isSystemProtected: false,
              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              code: request.code,
              name: request.name.trim(),
              normalizedName:
                normalizeCatalogName(request.name),
              slug: request.slug,
              description:
                request.description?.trim() ?? null,
              parentCategoryId:
                request.parentCategoryId,
              hierarchyPath: newPath,
              depth: newDepth,
              sortOrder: request.sortOrder,
              isFeatured: request.isFeatured,
              iconKey: request.iconKey,
              updatedById: actor.userId,
              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            fail('CATALOG_VERSION_CONFLICT')
          }

          if (!parentChanged) {
            return
          }

          const rows = await tx.category.findMany({
            where: {
              tenantId: actor.tenantId
            },
            select: {
              id: true,
              parentCategoryId: true,
              version: true,
              isSystemProtected: true
            }
          })

          const children = new Map<
            string,
            typeof rows
          >()

          for (const row of rows) {
            if (row.parentCategoryId === null) {
              continue
            }

            const list =
              children.get(row.parentCategoryId) ?? []

            list.push(row)
            children.set(row.parentCategoryId, list)
          }

          const visited = new Set<string>([
            current.id
          ])

          const queue: Array<{
            id: string
            path: string
            depth: number
          }> = [
            {
              id: current.id,
              path: newPath,
              depth: newDepth
            }
          ]

          while (queue.length > 0) {
            const parent = queue.shift()!

            for (
              const child of
              children.get(parent.id) ?? []
            ) {
              if (
                visited.has(child.id) ||
                child.isSystemProtected ||
                parent.depth >= MAX_CATEGORY_DEPTH
              ) {
                fail('CATALOG_CATEGORY_TREE_CONFLICT')
              }

              visited.add(child.id)

              const path =
                `${parent.path}/${child.id}`

              const depth = parent.depth + 1

              const result =
                await tx.category.updateMany({
                  where: {
                    tenantId: actor.tenantId,
                    id: child.id,
                    version: child.version
                  },
                  data: {
                    hierarchyPath: path,
                    depth,
                    updatedById: actor.userId,
                    version: {
                      increment: 1
                    }
                  }
                })

              if (result.count !== 1) {
                fail('CATALOG_VERSION_CONFLICT')
              }

              queue.push({
                id: child.id,
                path,
                depth
              })
            }
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findCategoryRow(
        actor.tenantId,
        request.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: CatalogStatusRequest
  ): Promise<CatalogCategory> {
    if (!isCatalogStatusRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.CATEGORIES_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          const current = await loadCategory(
            tx,
            actor.tenantId,
            request.id
          )

          if (
            current.isSystemProtected ||
            current.version !== request.version ||
            current.status === 'ARCHIVED'
          ) {
            fail('CATALOG_CATEGORY_LOCKED_OR_CONFLICT')
          }

          if (current.status === request.status) {
            return
          }

          if (request.status === 'ACTIVE') {
            await getAncestorIds(
              tx,
              actor.tenantId,
              current.parentCategoryId
            )
          } else {
            const childCount =
              await tx.category.count({
                where: {
                  tenantId: actor.tenantId,
                  parentCategoryId: current.id,
                  ...(request.status === 'INACTIVE'
                    ? {
                        status: 'ACTIVE' as const
                      }
                    : {})
                }
              })

            const productCount =
              await tx.product.count({
                where: {
                  tenantId: actor.tenantId,
                  categoryId: current.id,
                  ...(request.status === 'INACTIVE'
                    ? {
                        status: {
                          not: 'ARCHIVED' as const
                        }
                      }
                    : {})
                }
              })

            if (
              childCount > 0 ||
              productCount > 0
            ) {
              fail('CATALOG_CATEGORY_IN_USE')
            }
          }

          const now = new Date()

          const updated = await tx.category.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              version: request.version,
              isSystemProtected: false,
              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              status: request.status,
              activatedAt:
                request.status === 'ACTIVE'
                  ? now
                  : current.activatedAt,
              deactivatedAt:
                request.status === 'INACTIVE'
                  ? now
                  : current.deactivatedAt,
              archivedAt:
                request.status === 'ARCHIVED'
                  ? now
                  : null,
              updatedById: actor.userId,
              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            fail('CATALOG_VERSION_CONFLICT')
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findCategoryRow(
        actor.tenantId,
        request.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }
}

export const catalogCategoriesService =
  new CatalogCategoriesService()