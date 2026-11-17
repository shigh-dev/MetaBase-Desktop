// src/main/modules/products/products.lifecycle.service.ts

import {
  Prisma
} from '../../../../generated/prisma/client'

import {
  connectDatabase
} from '../../database/client'

import type {
  RpcContext
} from '../../platform/ipc/rpc-router'

import {
  isChangeProductStatusRequest
} from '../../../shared/contracts/products'

import type {
  ChangeProductStatusRequest,
  ProductRecord,
  ProductStatus
} from '../../../shared/contracts/products'

import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'

import {
  handleProductWriteError,
  productError,
  readProductRecord
} from './products.service'

type Transaction = Prisma.TransactionClient

const ALLOWED_TRANSITIONS: Record<
  ProductStatus,
  readonly ProductStatus[]
> = {
  DRAFT: [
    'ACTIVE',
    'ARCHIVED'
  ],
  ACTIVE: [
    'SUSPENDED',
    'DISCONTINUED'
  ],
  SUSPENDED: [
    'ACTIVE',
    'DISCONTINUED'
  ],
  DISCONTINUED: [
    'ACTIVE',
    'ARCHIVED'
  ],
  ARCHIVED: []
}

async function requireReadyForActivation(
  tx: Transaction,
  tenantId: string,
  productId: string
): Promise<void> {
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
          allowsFractionalQuantity: true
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

  if (
    product.kind === 'STOCK_ITEM' &&
    product.baseUnitId === null
  ) {
    productError('PRODUCT_BASE_UNIT_REQUIRED')
  }

  if (product.baseUnitId !== null) {
    const unit = product.baseUnit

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

  if (product.hasVariants) {
    const [activeVariants, defaultVariants] =
      await Promise.all([
        tx.productVariant.count({
          where: {
            tenantId,
            productId,
            status: 'ACTIVE',
            archivedAt: null
          }
        }),

        tx.productVariant.count({
          where: {
            tenantId,
            productId,
            status: 'ACTIVE',
            archivedAt: null,
            isDefault: true
          }
        })
      ])

    if (
      activeVariants < 1 ||
      defaultVariants !== 1
    ) {
      productError('PRODUCT_DEFAULT_VARIANT_REQUIRED')
    }
  }

  if (
    product.kind === 'STOCK_ITEM' &&
    product.baseUnitId !== null
  ) {
    const baseUnitCount = await tx.productUnit.count({
      where: {
        tenantId,
        productId,
        productVariantId: null,
        unitId: product.baseUnitId,
        isBaseUnit: true,
        status: 'ACTIVE',
        archivedAt: null
      }
    })

    if (baseUnitCount !== 1) {
      productError('PRODUCT_BASE_CONFIGURATION_REQUIRED')
    }

    if (product.trackInventory) {
      const stockUnitCount =
        await tx.productUnit.count({
          where: {
            tenantId,
            productId,
            productVariantId: null,
            status: 'ACTIVE',
            archivedAt: null,
            isStockUnit: true,
            isDefaultStockUnit: true
          }
        })

      if (stockUnitCount !== 1) {
        productError('PRODUCT_STOCK_UNIT_REQUIRED')
      }
    }
  }

  if (product.isSellable) {
    const defaultSalesUnitCount =
      await tx.productUnit.count({
        where: {
          tenantId,
          productId,
          productVariantId: null,
          status: 'ACTIVE',
          archivedAt: null,
          isSalesUnit: true,
          isDefaultSalesUnit: true
        }
      })

    if (defaultSalesUnitCount !== 1) {
      productError('PRODUCT_SALES_UNIT_REQUIRED')
    }
  }

  if (product.isPurchasable) {
    const defaultPurchaseUnitCount =
      await tx.productUnit.count({
        where: {
          tenantId,
          productId,
          productVariantId: null,
          status: 'ACTIVE',
          archivedAt: null,
          isPurchaseUnit: true,
          isDefaultPurchaseUnit: true
        }
      })

    if (defaultPurchaseUnitCount !== 1) {
      productError('PRODUCT_PURCHASE_UNIT_REQUIRED')
    }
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
              isSystemProtected: true,
              archivedAt: true
            }
          })

          if (!current) {
            productError('PRODUCT_NOT_FOUND')
          }

          if (
            current.version !== request.version
          ) {
            productError('PRODUCT_VERSION_CONFLICT')
          }

          if (
            current.isSystemProtected ||
            current.status === 'ARCHIVED' ||
            current.archivedAt !== null
          ) {
            productError('PRODUCT_READ_ONLY')
          }

          if (
            current.status === request.status
          ) {
            return
          }

          if (
            !ALLOWED_TRANSITIONS[
              current.status
            ].includes(request.status)
          ) {
            productError('PRODUCT_STATUS_TRANSITION_INVALID')
          }

          if (request.status === 'ACTIVE') {
            await requireReadyForActivation(
              tx,
              actor.tenantId,
              request.productId
            )
          }

          const now = new Date()

          const updated = await tx.product.updateMany({
            where: {
              id: request.productId,
              tenantId: actor.tenantId,
              version: request.version,
              status: current.status,
              isSystemProtected: false
            },
            data: {
              status: request.status,

              isFeatured:
                request.status === 'ACTIVE'
                  ? undefined
                  : false,

              activatedAt:
                request.status === 'ACTIVE'
                  ? now
                  : undefined,

              suspendedAt:
                request.status === 'SUSPENDED'
                  ? now
                  : undefined,

              discontinuedAt:
                request.status === 'DISCONTINUED'
                  ? now
                  : undefined,

              archivedAt:
                request.status === 'ARCHIVED'
                  ? now
                  : undefined,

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