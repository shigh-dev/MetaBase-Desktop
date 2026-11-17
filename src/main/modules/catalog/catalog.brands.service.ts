// src/main/modules/catalog/catalog.brands.service.ts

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
  isCatalogListRequest,
  isCatalogIdRequest,
  isCatalogBrandCreateRequest,
  isCatalogBrandUpdateRequest,
  isCatalogStatusRequest
} from '../../../shared/contracts/catalog'

import type {
  CatalogBrand,
  CatalogBrandCreateRequest,
  CatalogBrandUpdateRequest,
  CatalogIdRequest,
  CatalogListRequest,
  CatalogListResult,
  CatalogStatusRequest
} from '../../../shared/contracts/catalog'

import {
  authorizeCatalogOperation
} from './catalog.permissions'

const brandInclude = {
  _count: {
    select: {
      products: true
    }
  }
} as const

type BrandRow = Prisma.BrandGetPayload<{
  include: typeof brandInclude
}>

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

function toBrand(value: BrandRow): CatalogBrand {
  return {
    id: value.id,
    tenantId: value.tenantId,
    code: value.code,
    name: value.name,
    slug: value.slug,
    description: value.description,
    manufacturerName: value.manufacturerName,
    websiteUrl: value.websiteUrl,
    countryCode: value.countryCode,
    status: value.status,
    sortOrder: value.sortOrder,
    isFeatured: value.isFeatured,
    isSystemProtected: value.isSystemProtected,
    productCount: value._count.products,
    version: value.version,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString()
  }
}

async function findBrand(
  tenantId: string,
  id: string
): Promise<CatalogBrand> {
  const db = await connectDatabase()

  const brand = await db.brand.findFirst({
    where: {
      tenantId,
      id
    },
    include: brandInclude
  })

  if (!brand) {
    fail('CATALOG_BRAND_NOT_FOUND')
  }

  return toBrand(brand)
}

export class CatalogBrandsService {
  async list(
    context: RpcContext,
    request: CatalogListRequest
  ): Promise<CatalogListResult<CatalogBrand>> {
    if (!isCatalogListRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    const db = await connectDatabase()
    const search = request.search?.trim()

    const where: Prisma.BrandWhereInput = {
      tenantId: actor.tenantId,
      ...(request.status &&
      request.status !== 'ALL'
        ? {
            status: request.status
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

    const [items, total] = await Promise.all([
      db.brand.findMany({
        where,
        include: brandInclude,
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip:
          (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.brand.count({
        where
      })
    ])

    return {
      items: items.map(toBrand),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: CatalogIdRequest
  ): Promise<CatalogBrand> {
    if (!isCatalogIdRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    return findBrand(
      actor.tenantId,
      request.id
    )
  }

  async create(
    context: RpcContext,
    request: CatalogBrandCreateRequest
  ): Promise<CatalogBrand> {
    if (!isCatalogBrandCreateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.BRANDS_MANAGE
    )

    const db = await connectDatabase()

    try {
      const brand = await db.brand.create({
        data: {
          tenantId: actor.tenantId,
          code: request.code,
          name: request.name.trim(),
          normalizedName:
            normalizeCatalogName(request.name),
          slug: request.slug,
          description:
            request.description?.trim() ?? null,
          manufacturerName:
            request.manufacturerName?.trim() ?? null,
          websiteUrl: request.websiteUrl,
          countryCode: request.countryCode,
          sortOrder: request.sortOrder,
          isFeatured: request.isFeatured,
          isSystemProtected: false,
          status: 'ACTIVE',
          activatedAt: new Date(),
          createdById: actor.userId,
          updatedById: actor.userId
        }
      })

      return findBrand(
        actor.tenantId,
        brand.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: CatalogBrandUpdateRequest
  ): Promise<CatalogBrand> {
    if (!isCatalogBrandUpdateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.BRANDS_MANAGE
    )

    const db = await connectDatabase()

    try {
      const updated = await db.brand.updateMany({
        where: {
          tenantId: actor.tenantId,
          id: request.id,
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
          manufacturerName:
            request.manufacturerName?.trim() ?? null,
          websiteUrl: request.websiteUrl,
          countryCode: request.countryCode,
          sortOrder: request.sortOrder,
          isFeatured: request.isFeatured,
          updatedById: actor.userId,
          version: {
            increment: 1
          }
        }
      })

      if (updated.count !== 1) {
        fail('CATALOG_BRAND_LOCKED_OR_CONFLICT')
      }

      return findBrand(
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
  ): Promise<CatalogBrand> {
    if (!isCatalogStatusRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.BRANDS_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          const current = await tx.brand.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: request.id
            }
          })

          if (
            !current ||
            current.isSystemProtected ||
            current.status === 'ARCHIVED' ||
            current.version !== request.version
          ) {
            fail('CATALOG_BRAND_LOCKED_OR_CONFLICT')
          }

          if (current.status === request.status) {
            return
          }

          if (request.status !== 'ACTIVE') {
            const productCount =
              await tx.product.count({
                where: {
                  tenantId: actor.tenantId,
                  brandId: current.id,
                  ...(request.status === 'INACTIVE'
                    ? {
                        status: {
                          not: 'ARCHIVED' as const
                        }
                      }
                    : {})
                }
              })

            if (productCount > 0) {
              fail('CATALOG_BRAND_IN_USE')
            }
          }

          const now = new Date()

          const updated = await tx.brand.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version,
              isSystemProtected: false,
              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              status: request.status,
              isFeatured:
                request.status === 'ACTIVE'
                  ? current.isFeatured
                  : false,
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

      return findBrand(
        actor.tenantId,
        request.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }
}

export const catalogBrandsService =
  new CatalogBrandsService()