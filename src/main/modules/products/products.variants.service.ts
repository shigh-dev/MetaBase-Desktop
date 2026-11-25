// src/main/modules/products/products.variants.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isProductChildListRequest,
  isCreateProductVariantRequest,
  isUpdateProductVariantRequest,
  isChangeProductVariantStatusRequest
} from '../../../shared/contracts/product-variants'

import type {
  ProductChildListRequest,
  ProductChildListResult,
  ProductVariantRecord,
  CreateProductVariantRequest,
  UpdateProductVariantRequest,
  ChangeProductVariantStatusRequest,
  ProductVariantStatus
} from '../../../shared/contracts/product-variants'

import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'

import type { ProductActor } from './products.permissions'

import {
  productError,
  handleProductWriteError
} from './products.service'

type Tx = Prisma.TransactionClient

const include = {
  _count: {
    select: {
      barcodes: true,
      productUnits: true
    }
  }
} as const

type VariantRow = Prisma.ProductVariantGetPayload<{
  include: typeof include
}>

const transitions: Record<
  ProductVariantStatus,
  readonly ProductVariantStatus[]
> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'DISCONTINUED'],
  SUSPENDED: ['ACTIVE', 'DISCONTINUED'],
  DISCONTINUED: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

function toRecord(row: VariantRow): ProductVariantRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    productId: row.productId,

    variantKey: row.variantKey,
    sku: row.sku,
    skuNormalized: row.skuNormalized,

    name: row.name,
    displayName: row.displayName,
    description: row.description,

    isDefault: row.isDefault,
    isSellable: row.isSellable,
    isPurchasable: row.isPurchasable,
    isReturnable: row.isReturnable,

    attributeSignature: row.attributeSignature,
    optionSummary: row.optionSummary,

    manufacturerPartNumber:
      row.manufacturerPartNumber,

    modelNumber: row.modelNumber,
    countryOfOriginCode: row.countryOfOriginCode,

    weightGrams: row.weightGrams?.toString() ?? null,
    lengthMm: row.lengthMm,
    widthMm: row.widthMm,
    heightMm: row.heightMm,

    sortOrder: row.sortOrder,
    status: row.status,
    version: row.version,

    barcodeCount: row._count.barcodes,
    productUnitCount: row._count.productUnits,

    activatedAt: row.activatedAt?.toISOString() ?? null,
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    discontinuedAt: row.discontinuedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,

    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

async function requireParent(
  tx: Tx,
  tenantId: string,
  productId: string
) {
  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: productId
    },
    select: {
      id: true,
      status: true,
      hasVariants: true,
      isSystemProtected: true
    }
  })

  if (!product) {
    productError('PRODUCT_NOT_FOUND')
  }

  if (
    product.isSystemProtected ||
    !product.hasVariants ||
    product.status === 'ARCHIVED' ||
    product.status === 'DISCONTINUED'
  ) {
    productError('PRODUCT_VARIANTS_NOT_ALLOWED')
  }

  return product
}

function dataOf(request: CreateProductVariantRequest) {
  return {
    variantKey: request.variantKey,
    sku: request.sku,
    skuNormalized: request.sku?.toUpperCase() ?? null,

    name: request.name?.trim() ?? null,
    displayName: request.displayName?.trim() ?? null,
    description: request.description?.trim() ?? null,

    isDefault: request.isDefault,
    isSellable: request.isSellable,
    isPurchasable: request.isPurchasable,
    isReturnable: request.isReturnable,

    attributeSignature: request.attributeSignature,
    optionSummary: request.optionSummary,

    manufacturerPartNumber:
      request.manufacturerPartNumber,

    modelNumber: request.modelNumber,
    countryOfOriginCode: request.countryOfOriginCode,

    weightGrams:
      request.weightGrams === null
        ? null
        : BigInt(request.weightGrams),

    lengthMm: request.lengthMm,
    widthMm: request.widthMm,
    heightMm: request.heightMm,

    sortOrder: request.sortOrder
  }
}

async function read(
  tenantId: string,
  productId: string,
  id: string
): Promise<ProductVariantRecord> {
  const db = await connectDatabase()

  const row = await db.productVariant.findFirst({
    where: {
      tenantId,
      productId,
      id
    },
    include
  })

  if (!row) {
    productError('PRODUCT_VARIANT_NOT_FOUND')
  }

  return toRecord(row)
}

async function clearOtherDefaults(
  tx: Tx,
  actor: ProductActor,
  productId: string,
  exceptId?: string
): Promise<void> {
  await tx.productVariant.updateMany({
    where: {
      tenantId: actor.tenantId,
      productId,
      isDefault: true,
      status: {
        not: 'ARCHIVED'
      },
      archivedAt: null,

      ...(exceptId
        ? {
            id: {
              not: exceptId
            }
          }
        : {})
    },
    data: {
      isDefault: false,
      updatedById: actor.userId,

      version: {
        increment: 1
      }
    }
  })
}

async function ensureActiveDefault(
  tx: Tx,
  actor: ProductActor,
  productId: string
): Promise<void> {
  const product = await tx.product.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: productId
    },
    select: {
      status: true,
      hasVariants: true
    }
  })

  if (!product) {
    productError('PRODUCT_NOT_FOUND')
  }

  if (!product.hasVariants) {
    return
  }

  const activeVariants = await tx.productVariant.findMany({
    where: {
      tenantId: actor.tenantId,
      productId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true,
      version: true,
      isDefault: true
    },
    orderBy: [
      { sortOrder: 'asc' },
      { createdAt: 'asc' },
      { id: 'asc' }
    ]
  })

  if (activeVariants.length === 0) {
    if (product.status === 'ACTIVE') {
      productError('PRODUCT_DEFAULT_VARIANT_REQUIRED')
    }

    return
  }

  const defaults = activeVariants.filter(
    (variant) => variant.isDefault
  )

  if (defaults.length === 1) {
    return
  }

  if (defaults.length > 1) {
    productError('PRODUCT_DEFAULT_VARIANT_REQUIRED')
  }

  const selected = activeVariants[0]

  await clearOtherDefaults(
    tx,
    actor,
    productId,
    selected.id
  )

  const updated = await tx.productVariant.updateMany({
    where: {
      tenantId: actor.tenantId,
      productId,
      id: selected.id,
      version: selected.version,
      status: 'ACTIVE',
      archivedAt: null
    },
    data: {
      isDefault: true,
      updatedById: actor.userId,

      version: {
        increment: 1
      }
    }
  })

  if (updated.count !== 1) {
    productError('PRODUCT_VERSION_CONFLICT')
  }
}

export class ProductsVariantsService {
  async list(
    context: RpcContext,
    request: ProductChildListRequest
  ): Promise<ProductChildListResult<ProductVariantRecord>> {
    if (!isProductChildListRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )

    const db = await connectDatabase()

    const parent = await db.product.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.productId
      },
      select: {
        id: true
      }
    })

    if (!parent) {
      productError('PRODUCT_NOT_FOUND')
    }

    const where = {
      tenantId: actor.tenantId,
      productId: request.productId
    }

    const [items, total] = await Promise.all([
      db.productVariant.findMany({
        where,
        include,
        orderBy: [
          { sortOrder: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.productVariant.count({
        where
      })
    ])

    return {
      items: items.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async create(
    context: RpcContext,
    request: CreateProductVariantRequest
  ): Promise<ProductVariantRecord> {
    if (!isCreateProductVariantRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VARIANTS_MANAGE
    )

    const db = await connectDatabase()

    try {
      const id = await db.$transaction(
        async (tx) => {
          await requireParent(
            tx,
            actor.tenantId,
            request.productId
          )

          if (request.isDefault) {
            await clearOtherDefaults(
              tx,
              actor,
              request.productId
            )
          }

          const row = await tx.productVariant.create({
            data: {
              tenantId: actor.tenantId,
              productId: request.productId,

              ...dataOf(request),

              status: 'ACTIVE',
              activatedAt: new Date(),

              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },
            select: {
              id: true
            }
          })

          await ensureActiveDefault(
            tx,
            actor,
            request.productId
          )

          return row.id
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return read(
        actor.tenantId,
        request.productId,
        id
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateProductVariantRequest
  ): Promise<ProductVariantRecord> {
    if (!isUpdateProductVariantRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VARIANTS_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          await requireParent(
            tx,
            actor.tenantId,
            request.productId
          )

          const current = await tx.productVariant.findFirst({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              id: request.variantId
            }
          })

          if (!current) {
            productError('PRODUCT_VARIANT_NOT_FOUND')
          }

          if (current.version !== request.version) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          if (
            current.status === 'ARCHIVED' ||
            current.archivedAt !== null
          ) {
            productError('PRODUCT_READ_ONLY')
          }

          if (
            current.status !== 'DRAFT' &&
            (
              current.variantKey !== request.variantKey ||
              current.sku !== request.sku
            )
          ) {
            productError('PRODUCT_VARIANT_IDENTITY_LOCKED')
          }

          if (
            request.isDefault &&
            current.status === 'ACTIVE'
          ) {
            await clearOtherDefaults(
              tx,
              actor,
              request.productId,
              current.id
            )
          }

          const updated = await tx.productVariant.updateMany({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              id: current.id,
              version: request.version,
              archivedAt: null,

              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              ...dataOf(request),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          await ensureActiveDefault(
            tx,
            actor,
            request.productId
          )
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return read(
        actor.tenantId,
        request.productId,
        request.variantId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeProductVariantStatusRequest
  ): Promise<ProductVariantRecord> {
    if (!isChangeProductVariantStatusRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VARIANTS_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          await requireParent(
            tx,
            actor.tenantId,
            request.productId
          )

          const current = await tx.productVariant.findFirst({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              id: request.variantId
            }
          })

          if (!current) {
            productError('PRODUCT_VARIANT_NOT_FOUND')
          }

          if (current.version !== request.version) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          if (
            current.status === 'ARCHIVED' ||
            current.archivedAt !== null
          ) {
            productError('PRODUCT_READ_ONLY')
          }

          if (current.status === request.status) {
            return
          }

          if (
            !transitions[current.status].includes(
              request.status
            )
          ) {
            productError('PRODUCT_STATUS_TRANSITION_INVALID')
          }

          if (request.status === 'ARCHIVED') {
            const usages = await tx.productVariant.findFirst({
              where: {
                id: current.id,
                tenantId: actor.tenantId,
                productId: request.productId
              },
              select: {
                _count: {
                  select: {
                    barcodes: true,
                    attributeValues: true,
                    productUnits: true,
                    mediaAssets: true,
                    priceListItems: true,
                    branchPrices: true,
                    priceChanges: true,
                    discountRules: true,
                    stockMovements: true,
                    stockBalances: true,
                    stockReservations: true,
                    stockCountLines: true,
                    stockLots: true,
                    serialNumbers: true,
                    stockAllocations: true,
                    stockTransferLines: true,
                    purchaseOrderLines: true,
                    goodsReceiptLines: true,
                    purchaseInvoiceLines: true,
                    purchaseReturnLines: true,
                    salesOrderLines: true,
                    deliveryNoteLines: true,
                    salesInvoiceLines: true,
                    salesReturnLines: true
                  }
                }
              }
            })

            if (!usages) {
              productError('PRODUCT_VARIANT_NOT_FOUND')
            }

            if (
              Object.values(usages._count).some(
                (count) => count > 0
              )
            ) {
              productError('PRODUCT_VARIANT_IN_USE')
            }
          }

          if (
            request.status === 'ACTIVE' &&
            current.isDefault
          ) {
            await clearOtherDefaults(
              tx,
              actor,
              request.productId,
              current.id
            )
          }

          const now = new Date()

          const updated = await tx.productVariant.updateMany({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              id: current.id,
              version: request.version,
              status: current.status,
              archivedAt: null
            },
            data: {
              status: request.status,

              ...(request.status === 'ACTIVE'
                ? {
                    activatedAt: now
                  }
                : {
                    isDefault: false
                  }),

              ...(request.status === 'SUSPENDED'
                ? {
                    suspendedAt: now
                  }
                : {}),

              ...(request.status === 'DISCONTINUED'
                ? {
                    discontinuedAt: now
                  }
                : {}),

              ...(request.status === 'ARCHIVED'
                ? {
                    archivedAt: now
                  }
                : {}),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          await ensureActiveDefault(
            tx,
            actor,
            request.productId
          )
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return read(
        actor.tenantId,
        request.productId,
        request.variantId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsVariantsService =
  new ProductsVariantsService()