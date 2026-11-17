// src/main/modules/products/products.conversions.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductDetailListRequest,
  isCreateProductConversionRequest,
  isUpdateProductConversionRequest,
  isChangeProductConversionStatusRequest
} from '../../../shared/contracts/product-details'
import type {
  ProductDetailListRequest,
  ProductDetailListResult,
  ProductConversionRecord,
  ProductConversionValues,
  CreateProductConversionRequest,
  UpdateProductConversionRequest,
  ChangeProductConversionStatusRequest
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

function toRecord(
  row: {
    id: string
    productId: string
    fromUnitId: string
    fromUnitOwnerKey: string
    toUnitId: string
    toUnitOwnerKey: string
    numerator: bigint
    denominator: bigint
    isExact: boolean
    resultQuantityScale: number
    description: string | null
    status: ProductConversionRecord['status']
    version: number
    effectiveFrom: Date
    effectiveUntil: Date | null
    approvedAt: Date | null
    activatedAt: Date | null
    createdAt: Date
    updatedAt: Date
  }
): ProductConversionRecord {
  return {
    id: row.id,
    productId: row.productId,
    fromUnitId: row.fromUnitId,
    fromUnitOwnerKey: row.fromUnitOwnerKey,
    toUnitId: row.toUnitId,
    toUnitOwnerKey: row.toUnitOwnerKey,
    numerator: row.numerator.toString(),
    denominator: row.denominator.toString(),
    isExact: row.isExact,
    resultQuantityScale: row.resultQuantityScale,
    description: row.description,
    status: row.status,
    version: row.version,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: row.effectiveUntil?.toISOString() ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    activatedAt: row.activatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

async function requireProductAndUnits(
  tx: Tx,
  tenantId: string,
  request: ProductConversionValues
): Promise<void> {
  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: request.productId
    },
    select: {
      status: true,
      isSystemProtected: true
    }
  })
  if (!product) productError('PRODUCT_NOT_FOUND')
  if (
    product.isSystemProtected ||
    product.status === 'ARCHIVED'
  ) {
    productError('PRODUCT_READ_ONLY')
  }

  const units = await tx.productUnit.findMany({
    where: {
      tenantId,
      productId: request.productId,
      productVariantId: null,
      status: 'ACTIVE',
      archivedAt: null,
      OR: [
        {
          unitId: request.fromUnitId,
          unitOwnerKey: request.fromUnitOwnerKey
        },
        {
          unitId: request.toUnitId,
          unitOwnerKey: request.toUnitOwnerKey
        }
      ]
    },
    select: {
      unitId: true,
      unitOwnerKey: true,
      unit: {
        select: {
          dimension: true,
          status: true,
          tenantId: true,
          ownerKey: true
        }
      }
    }
  })

  const from = units.find(
    (unit) =>
      unit.unitId === request.fromUnitId &&
      unit.unitOwnerKey === request.fromUnitOwnerKey
  )
  const to = units.find(
    (unit) =>
      unit.unitId === request.toUnitId &&
      unit.unitOwnerKey === request.toUnitOwnerKey
  )

  if (!from || !to) {
    productError('PRODUCT_CONVERSION_UNIT_NOT_ASSIGNED')
  }
  if (
    from.unit.status !== 'ACTIVE' ||
    to.unit.status !== 'ACTIVE' ||
    from.unit.dimension !== to.unit.dimension ||
    ![null, tenantId].includes(from.unit.tenantId) ||
    ![null, tenantId].includes(to.unit.tenantId)
  ) {
    productError('PRODUCT_CONVERSION_UNIT_INCOMPATIBLE')
  }
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a
  let y = b
  while (y !== 0n) {
    const remainder = x % y
    x = y
    y = remainder
  }
  return x
}

function ratioData(request: ProductConversionValues) {
  let numerator = BigInt(request.numerator)
  let denominator = BigInt(request.denominator)

  const divisor = gcd(numerator, denominator)
  numerator /= divisor
  denominator /= divisor

  return {
    fromUnitId: request.fromUnitId,
    fromUnitOwnerKey: request.fromUnitOwnerKey,
    toUnitId: request.toUnitId,
    toUnitOwnerKey: request.toUnitOwnerKey,
    numerator,
    denominator,
    isExact: request.isExact,
    resultQuantityScale: request.resultQuantityScale,
    description: request.description,
    effectiveFrom: new Date(request.effectiveFrom),
    effectiveUntil: request.effectiveUntil === null
      ? null
      : new Date(request.effectiveUntil)
  }
}

async function requireNoActiveOverlap(
  tx: Tx,
  tenantId: string,
  productId: string,
  values: ProductConversionValues,
  excludeId?: string
): Promise<void> {
  const start = new Date(values.effectiveFrom)
  const end = values.effectiveUntil === null
    ? null
    : new Date(values.effectiveUntil)

  const others = await tx.unitConversion.findMany({
    where: {
      tenantId,
      productId,
      scopeKey: 'PRODUCT',
      status: 'ACTIVE',
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: [
        {
          fromUnitId: values.fromUnitId,
          fromUnitOwnerKey: values.fromUnitOwnerKey,
          toUnitId: values.toUnitId,
          toUnitOwnerKey: values.toUnitOwnerKey
        },
        {
          fromUnitId: values.toUnitId,
          fromUnitOwnerKey: values.toUnitOwnerKey,
          toUnitId: values.fromUnitId,
          toUnitOwnerKey: values.fromUnitOwnerKey
        }
      ]
    },
    select: {
      effectiveFrom: true,
      effectiveUntil: true
    }
  })

  for (const other of others) {
    const overlaps =
      (end === null || other.effectiveFrom < end) &&
      (
        other.effectiveUntil === null ||
        start < other.effectiveUntil
      )

    if (overlaps) {
      productError('PRODUCT_CONVERSION_PERIOD_OVERLAP')
    }
  }
}

async function read(
  tenantId: string,
  productId: string,
  id: string
): Promise<ProductConversionRecord> {
  const db = await connectDatabase()
  const row = await db.unitConversion.findFirst({
    where: { tenantId, productId, id }
  })
  if (!row) productError('PRODUCT_CONVERSION_NOT_FOUND')
  return toRecord(row)
}

export class ProductsConversionsService {
  async list(
    context: RpcContext,
    request: ProductDetailListRequest
  ): Promise<ProductDetailListResult<ProductConversionRecord>> {
    if (!isProductDetailListRequest(request)) {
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
      select: { id: true }
    })
    if (!parent) productError('PRODUCT_NOT_FOUND')
    const where = {
      tenantId: actor.tenantId,
      productId: request.productId
    }
    const [items, total] = await Promise.all([
      db.unitConversion.findMany({
        where,
        orderBy: [
          { effectiveFrom: 'desc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.unitConversion.count({ where })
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
    request: CreateProductConversionRequest
  ): Promise<ProductConversionRecord> {
    if (!isCreateProductConversionRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      const id = await db.$transaction(async (tx) => {
        await requireProductAndUnits(
          tx,
          actor.tenantId,
          request
        )

        const row = await tx.unitConversion.create({
          data: {
            tenantId: actor.tenantId,
            productId: request.productId,
            scopeKey: 'PRODUCT',
            ...ratioData(request),
            status: 'DRAFT',
            source: 'MANUAL',
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          },
          select: { id: true }
        })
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
    request: UpdateProductConversionRequest
  ): Promise<ProductConversionRecord> {
    if (!isUpdateProductConversionRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.unitConversion.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.conversionId
          }
        })
        if (!current) productError('PRODUCT_CONVERSION_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (
          current.isSystemProtected ||
          current.status !== 'DRAFT'
        ) {
          productError('PRODUCT_CONVERSION_LOCKED')
        }

        await requireProductAndUnits(
          tx,
          actor.tenantId,
          request
        )

        const updated = await tx.unitConversion.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.conversionId,
            version: request.version,
            status: 'DRAFT',
            isSystemProtected: false
          },
          data: {
            ...ratioData(request),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (updated.count !== 1) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
      return read(
        actor.tenantId,
        request.productId,
        request.conversionId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeProductConversionStatusRequest
  ): Promise<ProductConversionRecord> {
    if (!isChangeProductConversionStatusRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.UNITS_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.unitConversion.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.conversionId
          }
        })
        if (!current) productError('PRODUCT_CONVERSION_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (
          current.isSystemProtected ||
          current.status === 'ARCHIVED' ||
          current.status === 'SUPERSEDED'
        ) {
          productError('PRODUCT_CONVERSION_LOCKED')
        }
        if (current.status === request.status) return

        const allowed: Record<string, readonly string[]> = {
          DRAFT: ['ACTIVE', 'ARCHIVED'],
          ACTIVE: ['SUSPENDED', 'SUPERSEDED'],
          SUSPENDED: ['ACTIVE', 'SUPERSEDED', 'ARCHIVED']
        }
        if (!allowed[current.status]?.includes(request.status)) {
          productError('PRODUCT_STATUS_TRANSITION_INVALID')
        }

        if (request.status === 'ACTIVE') {
          const values: ProductConversionValues = {
            productId: current.productId,
            fromUnitId: current.fromUnitId,
            fromUnitOwnerKey: current.fromUnitOwnerKey,
            toUnitId: current.toUnitId,
            toUnitOwnerKey: current.toUnitOwnerKey,
            numerator: current.numerator.toString(),
            denominator: current.denominator.toString(),
            isExact: current.isExact,
            resultQuantityScale: current.resultQuantityScale,
            description: current.description,
            effectiveFrom: current.effectiveFrom.toISOString(),
            effectiveUntil:
              current.effectiveUntil?.toISOString() ?? null
          }
          await requireProductAndUnits(
            tx,
            actor.tenantId,
            values
          )
          await requireNoActiveOverlap(
            tx,
            actor.tenantId,
            current.productId,
            values,
            current.id
          )
        }

        const now = new Date()
        const updated = await tx.unitConversion.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.conversionId,
            version: request.version,
            status: current.status
          },
          data: {
            status: request.status,
            approvedById:
              request.status === 'ACTIVE'
                ? actor.userId
                : undefined,
            approvedAt:
              request.status === 'ACTIVE'
                ? now
                : undefined,
            activatedAt:
              request.status === 'ACTIVE'
                ? now
                : undefined,
            suspendedAt:
              request.status === 'SUSPENDED'
                ? now
                : undefined,
            supersededAt:
              request.status === 'SUPERSEDED'
                ? now
                : undefined,
            archivedAt:
              request.status === 'ARCHIVED'
                ? now
                : undefined,
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (updated.count !== 1) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
      return read(
        actor.tenantId,
        request.productId,
        request.conversionId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsConversionsService =
  new ProductsConversionsService()