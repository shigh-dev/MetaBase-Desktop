// src/main/modules/products/products.lifecycle.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import { isChangeProductStatusRequest } from '../../../shared/contracts/products'

import type {
  ChangeProductStatusRequest,
  ProductRecord,
  ProductStatus
} from '../../../shared/contracts/products'

import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'

import type { ProductActor } from './products.permissions'

import {
  handleProductWriteError,
  productError,
  readProductRecord
} from './products.service'

type Transaction = Prisma.TransactionClient

const ALLOWED_TRANSITIONS: Record<ProductStatus, readonly ProductStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'DISCONTINUED'],
  SUSPENDED: ['ACTIVE', 'DISCONTINUED'],
  DISCONTINUED: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

async function hasBusinessHistory(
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
          priceListItems: true,
          branchPrices: true,
          priceChanges: true,
          discountRules: true,
          taxRules: true,
          unitConversions: true,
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

async function prepareForActivation(
  tx: Transaction,
  actor: ProductActor,
  productId: string
): Promise<{ hasVariants: boolean }> {
  const tenantId = actor.tenantId

  const product = await tx.product.findFirst({
    where: {
      id: productId,
      tenantId
    },
    include: {
      category: {
        select: {
          status: true,
          archivedAt: true
        }
      },
      brand: {
        select: {
          status: true,
          archivedAt: true
        }
      },
      baseUnit: {
        select: {
          id: true,
          tenantId: true,
          ownerKey: true,
          status: true,
          archivedAt: true,
          allowsFractionalQuantity: true,
          quantityScale: true
        }
      }
    }
  })

  if (!product) {
    productError('PRODUCT_NOT_FOUND')
  }

  if (
    product.name.trim().length < 2 ||
    product.code.trim().length < 2
  ) {
    productError('PRODUCT_REQUIRED_FIELDS_MISSING')
  }

  if (
    product.categoryId !== null &&
    (
      !product.category ||
      product.category.status !== 'ACTIVE' ||
      product.category.archivedAt !== null
    )
  ) {
    productError('PRODUCT_CATEGORY_INVALID')
  }

  if (
    product.brandId !== null &&
    (
      !product.brand ||
      product.brand.status !== 'ACTIVE' ||
      product.brand.archivedAt !== null
    )
  ) {
    productError('PRODUCT_BRAND_INVALID')
  }

  if (
    product.kind !== 'STOCK_ITEM' &&
    (
      product.trackInventory ||
      product.trackLots ||
      product.trackSerialNumbers ||
      product.requiresExpiryDate
    )
  ) {
    productError('PRODUCT_INVENTORY_FLAGS_INVALID')
  }

  if (
    !product.trackInventory &&
    (
      product.trackLots ||
      product.trackSerialNumbers ||
      product.requiresExpiryDate
    )
  ) {
    productError('PRODUCT_INVENTORY_FLAGS_INVALID')
  }

  if (
    product.requiresExpiryDate &&
    !product.trackLots
  ) {
    productError('PRODUCT_EXPIRY_REQUIRES_LOTS')
  }

  const needsUnit =
    product.kind === 'STOCK_ITEM' ||
    product.trackInventory ||
    product.isSellable ||
    product.isPurchasable

  if (needsUnit && product.baseUnitId === null) {
    productError('PRODUCT_BASE_UNIT_REQUIRED')
  }

  const unit = product.baseUnit

  if (product.baseUnitId !== null) {
    if (
      !unit ||
      unit.status !== 'ACTIVE' ||
      unit.archivedAt !== null ||
      !(
        unit.tenantId === null ||
        (
          unit.tenantId === tenantId &&
          unit.ownerKey === tenantId
        )
      )
    ) {
      productError('PRODUCT_BASE_UNIT_INVALID')
    }

    if (
      product.allowFractionalQuantity &&
      !unit.allowsFractionalQuantity
    ) {
      productError('PRODUCT_FRACTIONAL_UNIT_INVALID')
    }
  }

  let history: boolean | undefined

  async function requireNoBusinessHistory(): Promise<void> {
    history ??= await hasBusinessHistory(
      tx,
      tenantId,
      productId
    )

    if (history) {
      productError('PRODUCT_DEPENDENCIES_EXIST')
    }
  }

  let hasVariants = product.hasVariants

  if (hasVariants) {
    const totalVariants = await tx.productVariant.count({
      where: {
        tenantId,
        productId
      }
    })

    if (
      totalVariants === 0 &&
      product.status === 'DRAFT'
    ) {
      await requireNoBusinessHistory()

      hasVariants = false
    } else {
      const activeVariants = await tx.productVariant.findMany({
        where: {
          tenantId,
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

      const defaults = activeVariants.filter(
        (variant) => variant.isDefault
      )

      if (
        activeVariants.length === 1 &&
        defaults.length === 0
      ) {
        const variant = activeVariants[0]

        const updated = await tx.productVariant.updateMany({
          where: {
            tenantId,
            productId,
            id: variant.id,
            version: variant.version,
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
      } else if (
        activeVariants.length === 0 ||
        defaults.length !== 1
      ) {
        productError('PRODUCT_DEFAULT_VARIANT_REQUIRED')
      }
    }
  }

  const productUnitCount = await tx.productUnit.count({
    where: {
      tenantId,
      productId
    }
  })

  if (
    product.status === 'DRAFT' &&
    productUnitCount === 0 &&
    unit !== null
  ) {
    await requireNoBusinessHistory()

    await tx.productUnit.create({
      data: {
        tenantId,
        productId,
        productVariantId: null,

        unitId: unit.id,
        unitOwnerKey: unit.ownerKey,

        targetKey: 'PRODUCT',
        status: 'ACTIVE',

        isBaseUnit: true,

        isStockUnit: product.trackInventory,
        isDefaultStockUnit: product.trackInventory,

        isSalesUnit: product.isSellable,
        isDefaultSalesUnit: product.isSellable,

        isPurchaseUnit: product.isPurchasable,
        isDefaultPurchaseUnit: product.isPurchasable,

        allowFractionalQuantity:
          product.allowFractionalQuantity,

        quantityScale:
          product.allowFractionalQuantity
            ? unit.quantityScale
            : 0,

        activatedAt: new Date(),
        createdById: actor.userId,
        updatedById: actor.userId,
        originDeviceId: actor.deviceId
      }
    })
  }

  const activeUnits = {
    tenantId,
    productId,
    productVariantId: null,
    status: 'ACTIVE' as const,
    archivedAt: null
  }

  if (
    product.kind === 'STOCK_ITEM' &&
    product.baseUnitId !== null
  ) {
    const count = await tx.productUnit.count({
      where: {
        ...activeUnits,
        unitId: product.baseUnitId,
        isBaseUnit: true
      }
    })

    if (count !== 1) {
      productError('PRODUCT_BASE_CONFIGURATION_REQUIRED')
    }
  }

  if (product.trackInventory) {
    const count = await tx.productUnit.count({
      where: {
        ...activeUnits,
        isStockUnit: true,
        isDefaultStockUnit: true
      }
    })

    if (count !== 1) {
      productError('PRODUCT_STOCK_UNIT_REQUIRED')
    }
  }

  if (product.isSellable) {
    const count = await tx.productUnit.count({
      where: {
        ...activeUnits,
        isSalesUnit: true,
        isDefaultSalesUnit: true
      }
    })

    if (count !== 1) {
      productError('PRODUCT_SALES_UNIT_REQUIRED')
    }
  }

  if (product.isPurchasable) {
    const count = await tx.productUnit.count({
      where: {
        ...activeUnits,
        isPurchaseUnit: true,
        isDefaultPurchaseUnit: true
      }
    })

    if (count !== 1) {
      productError('PRODUCT_PURCHASE_UNIT_REQUIRED')
    }
  }

  return {
    hasVariants
  }
}

export class ProductsLifecycleService {
  async changeStatus(
    context: RpcContext,
    request: ChangeProductStatusRequest
  ): Promise<ProductRecord> {
    if (!isChangeProductStatusRequest(request)) {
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
            },
            select: {
              id: true,
              version: true,
              status: true,
              hasVariants: true,
              isSystemProtected: true,
              archivedAt: true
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
            current.status === 'ARCHIVED' ||
            current.archivedAt !== null
          ) {
            productError('PRODUCT_READ_ONLY')
          }

          if (current.status === request.status) {
            return
          }

          if (
            !ALLOWED_TRANSITIONS[current.status].includes(
              request.status
            )
          ) {
            productError('PRODUCT_STATUS_TRANSITION_INVALID')
          }

          const prepared =
            request.status === 'ACTIVE'
              ? await prepareForActivation(
                  tx,
                  actor,
                  current.id
                )
              : {
                  hasVariants: current.hasVariants
                }

          const now = new Date()

          const updated = await tx.product.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              version: request.version,
              status: current.status,
              isSystemProtected: false,
              archivedAt: null
            },
            data: {
              status: request.status,
              hasVariants: prepared.hasVariants,

              ...(request.status === 'ACTIVE'
                ? {
                    activatedAt: now
                  }
                : {
                    isFeatured: false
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

export const productsLifecycleService =
  new ProductsLifecycleService()