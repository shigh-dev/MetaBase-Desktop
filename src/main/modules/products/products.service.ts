// src/main/modules/products/products.service.ts

import { deleteUnusedProductInTransaction, inspectProductDeletion, productDeletionCapabilities, unusedProductSelection } from './products.deletion.service'
import { prepareProductOpening } from '../inventory/inventory.opening.service'
import { parseOpeningQuantity, validOpeningQuantity } from '../../../shared/contracts/inventory-opening'
import { Prisma } from '../../../../generated/prisma/client'

import { connectDatabase } from '../../database/client'

import { RpcFault } from '../../platform/ipc/rpc-router'

import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { ProductRpcErrorCode } from '../../../shared/contracts/rpc'

import {
  isCreateProductRequest,
  isProductIdRequest,
  isProductListRequest,
  isUpdateProductRequest,
  normalizeProductName
} from '../../../shared/contracts/products'

import type {
  CreateProductRequest,
  CreateProductResult,
  ProductIdRequest,
  ProductListRequest,
  ProductListResult,
  ProductRecord,
  ProductValues,
  UpdateProductRequest
} from '../../../shared/contracts/products'

import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation,
  type ProductActor
} from './products.permissions'

import {
  allocateProductCode,
  resolveProductCreationUnit,
  createDefaultProductUnit
} from './products.presets.service'

import { isDeleteProductRequest, isProductDeletePreviewRequest, isProductStockRequest } from '../../../shared/contracts/products'
import type { DeleteProductRequest, DeleteProductResult, ProductDeletePreview, ProductDeletePreviewRequest, ProductStockRequest, ProductStockResult } from '../../../shared/contracts/products'
import { readProductStock } from '../inventory/inventory.product-stock.read'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'

type Transaction = Prisma.TransactionClient

export const productInclude = {
  category: {
    select: {
      id: true,
      code: true,
      name: true
    }
  },
  brand: {
    select: {
      id: true,
      code: true,
      name: true
    }
  },
  baseUnit: {
    select: {
      id: true,
      code: true,
      name: true,
      symbol: true,
      ownerKey: true,
      allowsFractionalQuantity: true
    }
  },
  _count: {
    select: {
      variants: true,
      barcodes: true,
      mediaAssets: true
    }
  }
} as const

type ProductRow = Prisma.ProductGetPayload<{
  include: typeof productInclude
}>

export function productError(
  code: ProductRpcErrorCode
): never {
  throw new RpcFault(code)
}

export function handleProductWriteError(
  error: unknown
): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === 'P2002') {
      productError('PRODUCT_DUPLICATE_VALUE')
    }

    if (error.code === 'P2028') throw new RpcFault('BUSY')

    if (error.code === 'P2034') {
      productError('PRODUCT_CONCURRENT_MODIFICATION')
    }

    if (error.code === 'P2025') {
      productError('PRODUCT_NOT_FOUND')
    }

    if (error.code === 'P2003') {
      productError('PRODUCT_REFERENCE_CONFLICT')
    }
  }

  throw error
}

function cleanNullable(
  value: string | null
): string | null {
  return value === null
    ? null
    : value.trim().replace(/\s+/g, ' ')
}

export function toProductRecord(
  product: ProductRow
): ProductRecord {
  const tags = Array.isArray(product.tags)
    ? product.tags.filter(
        (value): value is string =>
          typeof value === 'string'
      )
    : []

  return {
    id: product.id,
    tenantId: product.tenantId,

    code: product.code,
    name: product.name,
    normalizedName: product.normalizedName,
    shortName: product.shortName,
    description: product.description,
    internalNotes: product.internalNotes,

    kind: product.kind,
    status: product.status,

    categoryId: product.categoryId,
    brandId: product.brandId,
    baseUnitId: product.baseUnitId,

    category: product.category,
    brand: product.brand,
    baseUnit: product.baseUnit,

    hasVariants: product.hasVariants,
    isSellable: product.isSellable,
    isPurchasable: product.isPurchasable,
    isReturnable: product.isReturnable,

    trackInventory: product.trackInventory,
    trackLots: product.trackLots,
    trackSerialNumbers: product.trackSerialNumbers,
    requiresExpiryDate: product.requiresExpiryDate,

    allowFractionalQuantity:
      product.allowFractionalQuantity,

    isFeatured: product.isFeatured,
    isSystemProtected: product.isSystemProtected,

    manufacturerName: product.manufacturerName,
    manufacturerProductCode:
      product.manufacturerProductCode,

    modelName: product.modelName,
    countryOfOriginCode: product.countryOfOriginCode,

    defaultLocale: product.defaultLocale,
    searchKeywords: product.searchKeywords,

    tags,

    sortOrder: product.sortOrder,
    version: product.version,
    minimumStock: product.minimumStockQuantityScaled !== null && product.minimumStockQuantityScale !== null
      ? { amount: product.minimumStockQuantityScaled.toString(), scale: product.minimumStockQuantityScale } : null,

    variantCount: product._count.variants,
    barcodeCount: product._count.barcodes,
    mediaCount: product._count.mediaAssets,

    activatedAt:
      product.activatedAt?.toISOString() ?? null,

    suspendedAt:
      product.suspendedAt?.toISOString() ?? null,

    discontinuedAt:
      product.discontinuedAt?.toISOString() ?? null,

    archivedAt:
      product.archivedAt?.toISOString() ?? null,

    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString()
  }
}

export async function readProductRecord(
  tenantId: string,
  productId: string
): Promise<ProductRecord> {
  const prisma = await connectDatabase()

  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      tenantId
    },
    include: productInclude
  })

  if (!product) {
    productError('PRODUCT_NOT_FOUND')
  }

  return toProductRecord(product)
}

interface ExistingProductReferences {
  categoryId: string | null
  brandId: string | null
  baseUnitId: string | null
  allowFractionalQuantity: boolean
}

export async function validateProductReferences(
  tx: Transaction,
  tenantId: string,
  values: ProductValues,
  existing?: ExistingProductReferences
): Promise<void> {
  if (
    values.categoryId !== null &&
    (
      !existing ||
      existing.categoryId !== values.categoryId
    )
  ) {
    const category = await tx.category.findFirst({
      where: {
        id: values.categoryId,
        tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: {
        id: true
      }
    })

    if (!category) {
      productError('PRODUCT_CATEGORY_INVALID')
    }
  }

  if (
    values.brandId !== null &&
    (
      !existing ||
      existing.brandId !== values.brandId
    )
  ) {
    const brand = await tx.brand.findFirst({
      where: {
        id: values.brandId,
        tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: {
        id: true
      }
    })

    if (!brand) {
      productError('PRODUCT_BRAND_INVALID')
    }
  }

  if (
    values.baseUnitId !== null &&
    (
      !existing ||
      existing.baseUnitId !== values.baseUnitId ||
      existing.allowFractionalQuantity !==
        values.allowFractionalQuantity
    )
  ) {
    const unit = await tx.unit.findFirst({
      where: {
        id: values.baseUnitId,
        status: 'ACTIVE',
        archivedAt: null,
        OR: [
          {
            tenantId,
            ownerKey: tenantId
          },
          {
            tenantId: null
          }
        ]
      },
      select: {
        id: true,
        allowsFractionalQuantity: true
      }
    })

    if (!unit) {
      productError('PRODUCT_BASE_UNIT_INVALID')
    }

    if (
      values.allowFractionalQuantity &&
      !unit.allowsFractionalQuantity
    ) {
      productError('PRODUCT_FRACTIONAL_UNIT_INVALID')
    }
  }
}

function productData(values: ProductValues) {
  return {
    code: values.code,

    name: values.name.trim().replace(/\s+/g, ' '),
    normalizedName: normalizeProductName(values.name),

    shortName: cleanNullable(values.shortName),
    description: values.description?.trim() || null,
    internalNotes: values.internalNotes?.trim() || null,

    kind: values.kind,
    categoryId: values.categoryId,
    brandId: values.brandId,
    baseUnitId: values.baseUnitId,

    hasVariants: values.hasVariants,
    isSellable: values.isSellable,
    isPurchasable: values.isPurchasable,
    isReturnable: values.isReturnable,

    trackInventory: values.trackInventory,
    trackLots: values.trackLots,
    trackSerialNumbers: values.trackSerialNumbers,
    requiresExpiryDate: values.requiresExpiryDate,

    allowFractionalQuantity:
      values.allowFractionalQuantity,

    isFeatured: values.isFeatured,

    manufacturerName:
      cleanNullable(values.manufacturerName),

    manufacturerProductCode:
      cleanNullable(values.manufacturerProductCode),

    modelName:
      cleanNullable(values.modelName),

    countryOfOriginCode:
      values.countryOfOriginCode,

    defaultLocale: values.defaultLocale,

    searchKeywords:
      cleanNullable(values.searchKeywords),

    tags: values.tags.map((tag) => tag.trim()),

    sortOrder: values.sortOrder
  }
}

/** Shared transaction-aware product catalog query. */
export async function listProductsInTransaction(tx: Transaction, tenantId: string, request: ProductListRequest): Promise<ProductListResult> {
  const search = request.search?.trim()

  const where: Prisma.ProductWhereInput = {
    tenantId,

    ...(request.status === 'VISIBLE' ? { status: { not: 'ARCHIVED' }, archivedAt: null } : request.status && request.status !== 'ALL'
      ? { status: request.status }
      : {}),

    ...(request.kind && request.kind !== 'ALL'
      ? { kind: request.kind }
      : {}),

    ...(request.categoryId !== undefined
      ? { categoryId: request.categoryId }
      : {}),

    ...(request.brandId !== undefined
      ? { brandId: request.brandId }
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
                contains: normalizeProductName(search)
              }
            },
            {
              variants: {
                some: {
                  skuNormalized: {
                    contains: search.toUpperCase()
                  }
                }
              }
            },
            {
              barcodes: {
                some: {
                  normalizedValue: {
                    contains: search.toUpperCase()
                  }
                }
              }
            }
          ]
        }
      : {})
  }

  const [items, total] = await Promise.all([
    tx.product.findMany({
      where,
      include: productInclude,

      orderBy: [
        { sortOrder: 'asc' },
        { name: 'asc' },
        { id: 'asc' }
      ],

      skip:
        (request.page - 1) * request.pageSize,

      take: request.pageSize
    }),

    tx.product.count({
      where
    })
  ])

  return {
    items: items.map(toProductRecord),
    total,
    page: request.page,
    pageSize: request.pageSize
  }
}

export function minimumStockData(minimum: string | null, scale: number, fractional: boolean) {
  if (minimum === null) return { minimumStockQuantityScaled: null, minimumStockQuantityScale: null }
  const amount = parseOpeningQuantity(minimum, scale)
  if (amount === null || !validOpeningQuantity(amount, scale, fractional, null)) productError('PRODUCT_INVALID_REQUEST')
  return { minimumStockQuantityScaled: BigInt(amount), minimumStockQuantityScale: scale }
}

/** Caller authorizes the operation and owns the transaction. */
export async function createProductInTransaction(
  tx: Transaction, actor: ProductActor, request: CreateProductRequest,
  opening: Awaited<ReturnType<typeof prepareProductOpening>> | null,
  productId?: string, minimum: string | null = null
): Promise<CreateProductResult> {
  const unit = await resolveProductCreationUnit(tx, actor.tenantId, request)

  if (request.openingStock) {
    const quantity = parseOpeningQuantity(request.openingStock.quantity, unit.quantityScale)
    if (quantity === null || !validOpeningQuantity(quantity, unit.quantityScale, unit.allowsFractionalQuantity, null)) {
      productError('PRODUCT_OPENING_QUANTITY_INVALID')
    }
  }

  const code = await allocateProductCode(
    tx,
    actor.tenantId
  )

  const values: ProductValues = {
    code,
    name: request.name,
    description: request.description,
    modelName: request.modelName,
    categoryId: request.categoryId,
    defaultLocale: request.defaultLocale,
    shortName: null,
    internalNotes: null,
    kind: 'STOCK_ITEM',
    brandId: null,
    baseUnitId: unit.id,
    hasVariants: false,
    isSellable: true,
    isPurchasable: true,
    isReturnable: true,
    trackInventory: true,
    trackLots: false,
    trackSerialNumbers: false,
    requiresExpiryDate: false,
    allowFractionalQuantity: unit.allowsFractionalQuantity,
    isFeatured: false,
    manufacturerName: null,
    manufacturerProductCode: null,
    countryOfOriginCode: null,
    searchKeywords: null,
    tags: [],
    sortOrder: 0
  }

  await validateProductReferences(
    tx,
    actor.tenantId,
    values
  )

  const created = await tx.product.create({
    data: {
      tenantId: actor.tenantId,
      ...(productId ? { id: productId } : {}),

      ...productData(values),
      ...minimumStockData(minimum, unit.quantityScale, unit.allowsFractionalQuantity),

      status: 'ACTIVE',
      activatedAt: new Date(),
      isSystemProtected: false,

      createdById: actor.userId,
      updatedById: actor.userId,
      originDeviceId: actor.deviceId
    },
    select: {
      id: true
    }
  })

  await createDefaultProductUnit(
    tx,
    actor,
    created.id,
    unit,
    values
  )

  const openingStock = opening ? await opening(tx, created.id) : null

  const record = await tx.product.findFirst({
    where: {
      id: created.id,
      tenantId: actor.tenantId
    },
    include: productInclude
  })

  if (!record) {
    productError('PRODUCT_NOT_FOUND')
  }

  return { ...toProductRecord(record), openingStock }
}

export class ProductsService {
  async stock(context: RpcContext, request: ProductStockRequest): Promise<ProductStockResult> {
    if (!isProductStockRequest(request)) productError('PRODUCT_INVALID_REQUEST')
    const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.VIEW)
    const [inventory, warehouse] = await Promise.all([
      authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW, request.legalEntityId, request.branchId),
      authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW, request.legalEntityId, request.branchId)
    ])
    if ([inventory, warehouse].some(a=>a.tenantId!==actor.tenantId || a.userId!==actor.userId || a.deviceId!==actor.deviceId)) throw new RpcFault('ACCESS_DENIED')
    const scope = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId }
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      const products = await tx.product.findMany({ where: { tenantId: actor.tenantId, id: { in: [...request.productIds] } }, select: { id: true, baseUnitId: true } })
      if (products.length !== request.productIds.length) productError('PRODUCT_NOT_FOUND')
      const stock = await readProductStock(tx, scope, products)
      return { ...scope, items: products.map(p => ({ productId: p.id, summary: stock.get(p.id)!.summary })) }
    })
  }

  async deletePreview(context: RpcContext, request: ProductDeletePreviewRequest): Promise<ProductDeletePreview> {
    if (!isProductDeletePreviewRequest(request)) productError('PRODUCT_INVALID_REQUEST')
    const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)
    const capabilities = await productDeletionCapabilities(context, actor, true)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId }, select: unusedProductSelection })
        if (!row) productError('PRODUCT_NOT_FOUND')
        if (row.version !== request.version) productError('PRODUCT_VERSION_CONFLICT')
        return inspectProductDeletion(tx, actor.tenantId, row, capabilities, { context, actor })
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return handleProductWriteError(error) }
  }

  async deleteUnused(context: RpcContext, request: DeleteProductRequest): Promise<DeleteProductResult> {
    if (!isDeleteProductRequest(request)) productError('PRODUCT_INVALID_REQUEST')
    const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)
    const capabilities = await productDeletionCapabilities(context, actor, true)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => deleteUnusedProductInTransaction(tx, actor, request.productId, request.version, capabilities, request.fingerprint, context),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 15000 })
    } catch (error: unknown) { return handleProductWriteError(error) }
  }

  async list(
    context: RpcContext,
    request: ProductListRequest
  ): Promise<ProductListResult> {
    if (!isProductListRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )

    const prisma = await connectDatabase()
    return prisma.$transaction(tx => listProductsInTransaction(tx, actor.tenantId, request))
  }

  async get(
    context: RpcContext,
    request: ProductIdRequest
  ): Promise<ProductRecord> {
    if (!isProductIdRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )

    return readProductRecord(
      actor.tenantId,
      request.productId
    )
  }

  async create(
    context: RpcContext,
    request: CreateProductRequest
  ): Promise<CreateProductResult> {
    if (!isCreateProductRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MANAGE
    )

    const opening = request.openingStock ? await prepareProductOpening(context, actor, request.openingStock) : null
    const prisma = await connectDatabase()

    try {
      return await prisma.$transaction(
        async (tx) => {
          return createProductInTransaction(tx, actor, request, opening)
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: opening ? 20_000 : 15_000
        }
      )
    } catch (error: unknown) {
      handleProductWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateProductRequest
  ): Promise<ProductRecord> {
    if (!isUpdateProductRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MANAGE
    )

    const prisma = await connectDatabase()

    try {
      return await prisma.$transaction(
        async (tx) => {
          const current = await tx.product.findFirst({
            where: {
              id: request.productId,
              tenantId: actor.tenantId
            }
          })

          if (!current) {
            productError('PRODUCT_NOT_FOUND')
          }

          if (current.version !== request.version) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          if (
            current.isSystemProtected ||
            current.status === 'ARCHIVED'
          ) {
            productError('PRODUCT_READ_ONLY')
          }

          if (request.categoryId !== null && request.categoryId !== current.categoryId) {
            const category = await tx.category.findFirst({
              where: { id: request.categoryId, tenantId: actor.tenantId, status: 'ACTIVE', archivedAt: null },
              select: { id: true }
            })
            if (!category) productError('PRODUCT_CATEGORY_INVALID')
          }

          const updated = await tx.product.updateMany({
            where: {
              id: request.productId,
              tenantId: actor.tenantId,
              version: request.version,
              isSystemProtected: false,
              status: {
                not: 'ARCHIVED'
              }
            },

            data: {
              name: request.name.trim().replace(/\s+/g, ' '),
              normalizedName: normalizeProductName(request.name),
              description: request.description?.trim() || null,
              modelName: cleanNullable(request.modelName),
              categoryId: request.categoryId,

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          const record = await tx.product.findFirst({
            where: { id: request.productId, tenantId: actor.tenantId },
            include: productInclude
          })
          if (!record) productError('PRODUCT_NOT_FOUND')
          return toProductRecord(record)
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 15_000
        }
      )

    } catch (error: unknown) {
      handleProductWriteError(error)
    }
  }
}

export const productsService = new ProductsService()
