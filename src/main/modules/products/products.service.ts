// src/main/modules/products/products.service.ts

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
  ProductIdRequest,
  ProductListRequest,
  ProductListResult,
  ProductRecord,
  ProductValues,
  UpdateProductRequest
} from '../../../shared/contracts/products'

import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'

import {
  allocateProductCode,
  resolvePresetUnit,
  createDefaultProductUnit
} from './products.presets.service'

import { isDeleteProductRequest, isProductStockRequest } from '../../../shared/contracts/products'
import type { DeleteProductRequest, ProductStockRequest, ProductStockResult } from '../../../shared/contracts/products'
import { summarizeInventoryProduct, OVERVIEW_MAX_BALANCES } from '../../../shared/contracts/inventory-overview'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'

type Transaction = Prisma.TransactionClient

const productInclude = {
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

    if (error.code === 'P2034') {
      productError('PRODUCT_CONCURRENT_MODIFICATION')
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

function changesProtectedFields(
  current: {
    kind: ProductValues['kind']
    baseUnitId: string | null
    hasVariants: boolean
    trackInventory: boolean
    trackLots: boolean
    trackSerialNumbers: boolean
    requiresExpiryDate: boolean
    allowFractionalQuantity: boolean
  },
  request: UpdateProductRequest
): boolean {
  return (
    current.kind !== request.kind ||
    current.baseUnitId !== request.baseUnitId ||
    current.hasVariants !== request.hasVariants ||
    current.trackInventory !== request.trackInventory ||
    current.trackLots !== request.trackLots ||
    current.trackSerialNumbers !== request.trackSerialNumbers ||
    current.requiresExpiryDate !== request.requiresExpiryDate ||
    current.allowFractionalQuantity !==
      request.allowFractionalQuantity
  )
}

async function hasProtectedDependencies(
  tx: Transaction,
  tenantId: string,
  productId: string
): Promise<boolean> {
  const product = await tx.product.findFirst({
    where: {
      id: productId,
      tenantId
    },
    select: {
      _count: {
        select: {
          variants: true,
          productUnits: true,
          unitConversions: true,
          priceListItems: true,
          branchPrices: true,
          priceChanges: true,
          discountRules: true,
          taxRules: true,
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

  if (!product) {
    productError('PRODUCT_NOT_FOUND')
  }

  return Object.values(product._count).some(
    (count) => count > 0
  )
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
      const products = await tx.product.findMany({ where: { tenantId: actor.tenantId, id: { in: [...request.productIds] } }, select: {
        id: true, baseUnitId: true,
        _count: { select: { stockBalances: { where: scope }, stockMovements: { where: scope } } },
        stockBalances: { where: scope, orderBy: { id: 'asc' }, take: OVERVIEW_MAX_BALANCES, select: {
          unitId: true, status: true, quantityScale: true, onHandQuantityScaled: true, reservedQuantityScaled: true,
          availableQuantityScaled: true, quarantinedQuantityScaled: true, damagedQuantityScaled: true, sourceMovementCount: true
        } }
      } })
      if (products.length !== request.productIds.length) productError('PRODUCT_NOT_FOUND')
      return { ...scope, items: products.map(p=>({productId:p.id,summary:summarizeInventoryProduct(p.baseUnitId,p._count.stockBalances,p._count.stockMovements,p.stockBalances)})) }
    })
  }

  async deleteUnused(context: RpcContext, request: DeleteProductRequest): Promise<{ deleted: true; productId: string }> {
    if (!isDeleteProductRequest(request)) productError('PRODUCT_INVALID_REQUEST')
    const actor = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)
    const db = await connectDatabase()
    const scope = { tenantId: actor.tenantId, productId: request.productId }
    try {
      return await db.$transaction(async tx => {
        const row = await tx.product.findFirst({ where: { tenantId: actor.tenantId, id: request.productId }, select: {
          id: true, version: true, isSystemProtected: true,
          _count: { select: { mediaAssets: true, priceListItems: true, branchPrices: true, priceChanges: true,
            discountRules: true, taxRules: true, stockMovements: true, stockBalances: true, stockReservations: true,
            stockCountLines: true, stockLots: true, serialNumbers: true, stockAllocations: true, stockTransferLines: true,
            purchaseOrderLines: true, goodsReceiptLines: true, purchaseInvoiceLines: true, purchaseReturnLines: true,
            salesOrderLines: true, deliveryNoteLines: true, salesInvoiceLines: true, salesReturnLines: true } }
        } })
        if (!row) productError('PRODUCT_NOT_FOUND')
        if (row.isSystemProtected) productError('PRODUCT_READ_ONLY')
        if (row.version !== request.version) productError('PRODUCT_VERSION_CONFLICT')
        if (Object.values(row._count).some(count=>count>0)) productError('PRODUCT_DEPENDENCIES_EXIST')
        await tx.productBarcode.deleteMany({where:scope})
        await tx.productAttributeValue.deleteMany({where:scope})
        await tx.unitConversion.deleteMany({where:scope})
        await tx.productUnit.deleteMany({where:scope})
        await tx.productVariant.deleteMany({where:scope})
        const deleted = await tx.product.deleteMany({where:{tenantId:actor.tenantId,id:request.productId,version:request.version,isSystemProtected:false}})
        if (deleted.count!==1) productError('PRODUCT_VERSION_CONFLICT')
        return {deleted:true as const,productId:row.id}
      }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable,maxWait:5000,timeout:15000})
    } catch (error: unknown) { return handleProductWriteError(error) }
  }

  async nextCode(
    context: RpcContext
  ): Promise<string> {
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MANAGE
    )

    return allocateProductCode(
      await connectDatabase(),
      actor.tenantId
    )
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
    const search = request.search?.trim()

    const where: Prisma.ProductWhereInput = {
      tenantId: actor.tenantId,

      ...(request.status && request.status !== 'ALL'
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
      prisma.product.findMany({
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

      prisma.product.count({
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
  ): Promise<ProductRecord> {
    if (!isCreateProductRequest(request)) {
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
          const unit = await resolvePresetUnit(
            tx,
            request.presetUnitCode
          )

          const code = await allocateProductCode(
            tx,
            actor.tenantId
          )

          const values: ProductValues = {
            ...request,
            code,
            baseUnitId: unit.id,
            allowFractionalQuantity:
              unit.allowsFractionalQuantity
          }

          await validateProductReferences(
            tx,
            actor.tenantId,
            values
          )

          const ready = !values.hasVariants

          const created = await tx.product.create({
            data: {
              tenantId: actor.tenantId,

              ...productData(values),

              status: 'DRAFT',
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

          if (ready) {
            await tx.product.update({
              where: {
                id: created.id
              },
              data: {
                status: 'ACTIVE',
                activatedAt: new Date()
              }
            })
          }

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
      await prisma.$transaction(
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

          if (request.code !== current.code) {
            productError('PRODUCT_READ_ONLY')
          }

          await validateProductReferences(
            tx,
            actor.tenantId,
            request,
            current
          )

          if (current.status === 'ACTIVE') {
            if (request.isSellable && !current.isSellable) {
              const count = await tx.productUnit.count({
                where: {
                  tenantId: actor.tenantId,
                  productId: current.id,
                  productVariantId: null,
                  status: 'ACTIVE',
                  archivedAt: null,
                  isSalesUnit: true,
                  isDefaultSalesUnit: true
                }
              })

              if (count !== 1) {
                productError('PRODUCT_SALES_UNIT_REQUIRED')
              }
            }

            if (
              request.isPurchasable &&
              !current.isPurchasable
            ) {
              const count = await tx.productUnit.count({
                where: {
                  tenantId: actor.tenantId,
                  productId: current.id,
                  productVariantId: null,
                  status: 'ACTIVE',
                  archivedAt: null,
                  isPurchaseUnit: true,
                  isDefaultPurchaseUnit: true
                }
              })

              if (count !== 1) {
                productError('PRODUCT_PURCHASE_UNIT_REQUIRED')
              }
            }
          }

          if (
            changesProtectedFields(current, request) &&
            await hasProtectedDependencies(
              tx,
              actor.tenantId,
              current.id
            )
          ) {
            productError('PRODUCT_DEPENDENCIES_EXIST')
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
              ...productData(request),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            productError('PRODUCT_VERSION_CONFLICT')
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 15_000
        }
      )

      return readProductRecord(
        actor.tenantId,
        request.productId
      )
    } catch (error: unknown) {
      handleProductWriteError(error)
    }
  }
}

export const productsService = new ProductsService()