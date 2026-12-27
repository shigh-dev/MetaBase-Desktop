import { requireSelectableUnit } from "../catalog/catalog.unit-visibility"
// src/main/modules/products/products.units.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductDetailListRequest,
  isCreateProductUnitRequest,
  isUpdateProductUnitRequest,
  isChangeProductUnitStatusRequest
} from '../../../shared/contracts/product-details'
import type {
  ProductDetailListRequest,
  ProductDetailListResult,
  ProductUnitRecord,
  CreateProductUnitRequest,
  UpdateProductUnitRequest,
  ChangeProductUnitStatusRequest,
  ProductUnitValues
} from '../../../shared/contracts/product-details'
import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'
import {
  productError,
  handleProductWriteError
} from './products.service'

type Tx = Prisma.TransactionClient

const include = {
  unit: {
    select: {
      name: true,
      symbol: true
    }
  }
} as const

type UnitRow = Prisma.ProductUnitGetPayload<{
  include: typeof include
}>

function fromBigInt(value: bigint | null): string | null {
  return value?.toString() ?? null
}

function toRecord(row: UnitRow): ProductUnitRecord {
  return {
    id: row.id,
    productId: row.productId,
    productVariantId: row.productVariantId,
    unitId: row.unitId,
    unitOwnerKey: row.unitOwnerKey,
    targetKey: row.targetKey,
    code: row.code,
    displayName: row.displayName,
    shortName: row.shortName,
    description: row.description,
    status: row.status,
    isBaseUnit: row.isBaseUnit,
    isStockUnit: row.isStockUnit,
    isSalesUnit: row.isSalesUnit,
    isPurchaseUnit: row.isPurchaseUnit,
    isDefaultSalesUnit: row.isDefaultSalesUnit,
    isDefaultPurchaseUnit: row.isDefaultPurchaseUnit,
    isDefaultStockUnit: row.isDefaultStockUnit,
    allowFractionalQuantity: row.allowFractionalQuantity,
    quantityScale: row.quantityScale,
    quantityStepScaled: fromBigInt(row.quantityStepScaled),
    minimumSaleQuantityScaled:
      fromBigInt(row.minimumSaleQuantityScaled),
    maximumSaleQuantityScaled:
      fromBigInt(row.maximumSaleQuantityScaled),
    minimumPurchaseQuantityScaled:
      fromBigInt(row.minimumPurchaseQuantityScaled),
    maximumPurchaseQuantityScaled:
      fromBigInt(row.maximumPurchaseQuantityScaled),
    packagingLabel: row.packagingLabel,
    packagingCode: row.packagingCode,
    unitsPerPackageNumerator:
      fromBigInt(row.unitsPerPackageNumerator),
    unitsPerPackageDenominator:
      fromBigInt(row.unitsPerPackageDenominator),
    sortOrder: row.sortOrder,
    version: row.version,
    unitName: row.unit.name,
    unitSymbol: row.unit.symbol,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function asBigInt(value: string | null): bigint | null {
  return value === null ? null : BigInt(value)
}

function checkRange(
  minimum: string | null,
  maximum: string | null
): void {
  if (
    minimum !== null &&
    maximum !== null &&
    BigInt(minimum) > BigInt(maximum)
  ) {
    productError('PRODUCT_UNIT_RANGE_INVALID')
  }
}

function valuesData(request: ProductUnitValues) {
  checkRange(
    request.minimumSaleQuantityScaled,
    request.maximumSaleQuantityScaled
  )
  checkRange(
    request.minimumPurchaseQuantityScaled,
    request.maximumPurchaseQuantityScaled
  )
  return {
    code: request.code,
    displayName: request.displayName,
    shortName: request.shortName,
    description: request.description,
    isBaseUnit: request.isBaseUnit,
    isStockUnit: request.isStockUnit,
    isSalesUnit: request.isSalesUnit,
    isPurchaseUnit: request.isPurchaseUnit,
    isDefaultSalesUnit: request.isDefaultSalesUnit,
    isDefaultPurchaseUnit: request.isDefaultPurchaseUnit,
    isDefaultStockUnit: request.isDefaultStockUnit,
    allowFractionalQuantity: request.allowFractionalQuantity,
    quantityScale: request.quantityScale,
    quantityStepScaled: asBigInt(request.quantityStepScaled),
    minimumSaleQuantityScaled:
      asBigInt(request.minimumSaleQuantityScaled),
    maximumSaleQuantityScaled:
      asBigInt(request.maximumSaleQuantityScaled),
    minimumPurchaseQuantityScaled:
      asBigInt(request.minimumPurchaseQuantityScaled),
    maximumPurchaseQuantityScaled:
      asBigInt(request.maximumPurchaseQuantityScaled),
    packagingLabel: request.packagingLabel,
    packagingCode: request.packagingCode,
    unitsPerPackageNumerator:
      asBigInt(request.unitsPerPackageNumerator),
    unitsPerPackageDenominator:
      asBigInt(request.unitsPerPackageDenominator),
    sortOrder: request.sortOrder
  }
}

async function ensureProductAndUnit(
  tx: Tx,
  tenantId: string,
  request: ProductUnitValues
): Promise<void> {
  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: request.productId
    },
    select: {
      id: true,
      status: true,
      baseUnitId: true,
      kind: true,
      isSystemProtected: true,
      trackInventory: true,
      allowFractionalQuantity: true
    }
  })
  if (!product) productError('PRODUCT_NOT_FOUND')
  if (
    product.status === 'ARCHIVED' ||
    product.isSystemProtected
  ) {
    productError('PRODUCT_READ_ONLY')
  }

  const unit = await tx.unit.findFirst({
    where: {
      id: request.unitId,
      ownerKey: request.unitOwnerKey,
      status: 'ACTIVE',
      archivedAt: null,
      OR: [
        { tenantId: null },
        { tenantId, ownerKey: tenantId }
      ]
    },
    select: {
      id: true,
      allowsFractionalQuantity: true,
      quantityScale: true
    }
  })
  if (!unit) productError('PRODUCT_UNIT_INVALID')

  if (
    request.allowFractionalQuantity &&
    !unit.allowsFractionalQuantity
  ) {
    productError('PRODUCT_FRACTIONAL_UNIT_INVALID')
  }
  if (request.quantityScale > unit.quantityScale) {
    productError('PRODUCT_UNIT_SCALE_INVALID')
  }

  if (request.productVariantId !== null) {
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId,
        productId: request.productId,
        id: request.productVariantId,
        status: { not: 'ARCHIVED' }
      },
      select: { id: true }
    })
    if (!variant) productError('PRODUCT_VARIANT_NOT_FOUND')
  }

  if (
    request.isBaseUnit &&
    (
      request.productVariantId !== null ||
      product.baseUnitId !== request.unitId
    )
  ) {
    productError('PRODUCT_BASE_UNIT_INVALID')
  }

  if (
    request.isStockUnit &&
    (
      product.kind !== 'STOCK_ITEM' ||
      !product.trackInventory
    )
  ) {
    productError('PRODUCT_STOCK_UNIT_NOT_ALLOWED')
  }

  if (
    request.isBaseUnit &&
    request.allowFractionalQuantity !==
      product.allowFractionalQuantity
  ) {
    productError('PRODUCT_BASE_FRACTION_MISMATCH')
  }
}

async function clearDefaults(
  tx: Tx,
  tenantId: string,
  request: ProductUnitValues,
  exceptId?: string
): Promise<void> {
  const baseWhere = {
    tenantId,
    productId: request.productId,
    productVariantId: request.productVariantId,
    status: 'ACTIVE' as const,
    ...(exceptId ? { id: { not: exceptId } } : {})
  }

  for (const flag of [
    'isDefaultSalesUnit',
    'isDefaultPurchaseUnit',
    'isDefaultStockUnit',
    'isBaseUnit'
  ] as const) {
    if (!request[flag]) continue

    await tx.productUnit.updateMany({
      where: {
        ...baseWhere,
        [flag]: true
      },
      data: {
        [flag]: false,
        version: { increment: 1 }
      }
    })
  }
}

async function ensureActiveDefaults(
  tx: Tx,
  tenantId: string,
  productId: string
): Promise<void> {
  const product = await tx.product.findFirst({
    where: { tenantId, id: productId },
    select: {
      status: true,
      kind: true,
      baseUnitId: true,
      trackInventory: true,
      isSellable: true,
      isPurchasable: true
    }
  })
  if (!product || product.status !== 'ACTIVE') return

  const units = await tx.productUnit.findMany({
    where: {
      tenantId,
      productId,
      productVariantId: null,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      unitId: true,
      isBaseUnit: true,
      isSalesUnit: true,
      isPurchaseUnit: true,
      isStockUnit: true,
      isDefaultSalesUnit: true,
      isDefaultPurchaseUnit: true,
      isDefaultStockUnit: true
    }
  })
  const exactOne = (
    predicate: (value: (typeof units)[number]) => boolean
  ): boolean => units.filter(predicate).length === 1

  if (
    product.kind === 'STOCK_ITEM' &&
    !exactOne(
      (unit) =>
        unit.isBaseUnit &&
        unit.unitId === product.baseUnitId
    )
  ) {
    productError('PRODUCT_BASE_CONFIGURATION_REQUIRED')
  }

  if (
    product.trackInventory &&
    !exactOne(
      (unit) => unit.isStockUnit && unit.isDefaultStockUnit
    )
  ) {
    productError('PRODUCT_STOCK_UNIT_REQUIRED')
  }

  if (
    product.isSellable &&
    !exactOne(
      (unit) => unit.isSalesUnit && unit.isDefaultSalesUnit
    )
  ) {
    productError('PRODUCT_SALES_UNIT_REQUIRED')
  }

  if (
    product.isPurchasable &&
    !exactOne(
      (unit) => unit.isPurchaseUnit && unit.isDefaultPurchaseUnit
    )
  ) {
    productError('PRODUCT_PURCHASE_UNIT_REQUIRED')
  }
}

async function read(
  tenantId: string,
  productId: string,
  id: string
): Promise<ProductUnitRecord> {
  const db = await connectDatabase()
  const row = await db.productUnit.findFirst({
    where: { tenantId, productId, id },
    include
  })
  if (!row) productError('PRODUCT_UNIT_NOT_FOUND')
  return toRecord(row)
}

export class ProductsUnitsService {
  async list(
    context: RpcContext,
    request: ProductDetailListRequest
  ): Promise<ProductDetailListResult<ProductUnitRecord>> {
    if (!isProductDetailListRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )
    const db = await connectDatabase()
    const product = await db.product.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.productId
      },
      select: { id: true }
    })
    if (!product) productError('PRODUCT_NOT_FOUND')

    const where = {
      tenantId: actor.tenantId,
      productId: request.productId
    }
    const [rows, total] = await Promise.all([
      db.productUnit.findMany({
        where,
        include,
        orderBy: [
          { sortOrder: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.productUnit.count({ where })
    ])
    return {
      items: rows.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async create(
    context: RpcContext,
    request: CreateProductUnitRequest
  ): Promise<ProductUnitRecord> {
    if (!isCreateProductUnitRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      const id = await db.$transaction(async (tx) => {
        if (!await requireSelectableUnit(tx, actor.tenantId, request.unitId)) productError("PRODUCT_UNIT_INVALID")
        await ensureProductAndUnit(
          tx,
          actor.tenantId,
          request
        )
        await clearDefaults(tx, actor.tenantId, request)

        const row = await tx.productUnit.create({
          data: {
            tenantId: actor.tenantId,
            productId: request.productId,
            productVariantId: request.productVariantId,
            unitId: request.unitId,
            unitOwnerKey: request.unitOwnerKey,
            targetKey: request.productVariantId === null
              ? 'PRODUCT'
              : `VARIANT:${request.productVariantId}`,
            ...valuesData(request),
            status: 'ACTIVE',
            activatedAt: new Date(),
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          },
          select: { id: true }
        })
        await ensureActiveDefaults(
          tx,
          actor.tenantId,
          request.productId
        )
        return row.id
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
      return read(actor.tenantId, request.productId, id)
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateProductUnitRequest
  ): Promise<ProductUnitRecord> {
    if (!isUpdateProductUnitRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productUnit.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.productUnitId
          }
        })
        if (!current) productError('PRODUCT_UNIT_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }
        if (
          current.unitId !== request.unitId ||
          current.unitOwnerKey !== request.unitOwnerKey ||
          current.productVariantId !== request.productVariantId
        ) {
          productError('PRODUCT_UNIT_IDENTITY_LOCKED')
        }

        await ensureProductAndUnit(
          tx,
          actor.tenantId,
          request
        )
        await clearDefaults(
          tx,
          actor.tenantId,
          request,
          current.id
        )

        const updated = await tx.productUnit.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: current.id,
            version: request.version,
            status: { not: 'ARCHIVED' }
          },
          data: {
            ...valuesData(request),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (updated.count !== 1) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        await ensureActiveDefaults(
          tx,
          actor.tenantId,
          request.productId
        )
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
      return read(
        actor.tenantId,
        request.productId,
        request.productUnitId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeProductUnitStatusRequest
  ): Promise<ProductUnitRecord> {
    if (!isChangeProductUnitStatusRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productUnit.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.productUnitId
          }
        })
        if (!current) productError('PRODUCT_UNIT_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }
        if (current.status === request.status) return

        const product = await tx.product.findFirst({
          where: {
            tenantId: actor.tenantId,
            id: request.productId
          },
          select: {
            status: true,
            isSystemProtected: true
          }
        })
        if (
          !product ||
          product.status === 'ARCHIVED' ||
          product.isSystemProtected
        ) {
          productError('PRODUCT_READ_ONLY')
        }

        if (request.status === 'ARCHIVED') {
          const references = await tx.unitConversion.count({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              OR: [
                {
                  fromUnitOwnerKey: current.unitOwnerKey,
                  fromUnitId: current.unitId
                },
                {
                  toUnitOwnerKey: current.unitOwnerKey,
                  toUnitId: current.unitId
                }
              ],
              status: { in: ['ACTIVE', 'SUSPENDED'] }
            }
          })
          if (references > 0) {
            productError('PRODUCT_UNIT_IN_USE')
          }
        }

        const now = new Date()
        const updated = await tx.productUnit.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: current.id,
            version: request.version,
            status: current.status
          },
          data: {
            status: request.status,
            activatedAt:
              request.status === 'ACTIVE' ? now : undefined,
            suspendedAt:
              request.status === 'SUSPENDED' ? now : undefined,
            archivedAt:
              request.status === 'ARCHIVED' ? now : undefined,
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (updated.count !== 1) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        await ensureActiveDefaults(
          tx,
          actor.tenantId,
          request.productId
        )
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
      return read(
        actor.tenantId,
        request.productId,
        request.productUnitId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsUnitsService =
  new ProductsUnitsService()