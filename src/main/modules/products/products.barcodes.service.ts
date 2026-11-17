// src/main/modules/products/products.barcodes.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductChildListRequest,
  isCreateProductBarcodeRequest,
  isUpdateProductBarcodeRequest,
  isChangeProductBarcodeStatusRequest,
  normalizeProductBarcode
} from '../../../shared/contracts/product-variants'
import type {
  ProductChildListRequest,
  ProductChildListResult,
  ProductBarcodeRecord,
  ProductBarcodeValues,
  CreateProductBarcodeRequest,
  UpdateProductBarcodeRequest,
  ChangeProductBarcodeStatusRequest
} from '../../../shared/contracts/product-variants'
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
    tenantId: string
    productId: string
    productVariantId: string | null
    value: string
    normalizedValue: string
    format: ProductBarcodeRecord['format']
    status: ProductBarcodeRecord['status']
    label: string | null
    description: string | null
    isPrimary: boolean
    isInternal: boolean
    isSupplierAssigned: boolean
    sortOrder: number
    version: number
    createdAt: Date
    updatedAt: Date
    archivedAt: Date | null
  }
): ProductBarcodeRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    productId: row.productId,
    productVariantId: row.productVariantId,
    value: row.value,
    normalizedValue: row.normalizedValue,
    format: row.format,
    status: row.status,
    label: row.label,
    description: row.description,
    isPrimary: row.isPrimary,
    isInternal: row.isInternal,
    isSupplierAssigned: row.isSupplierAssigned,
    sortOrder: row.sortOrder,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null
  }
}

async function ensureTarget(
  tx: Tx,
  tenantId: string,
  productId: string,
  variantId: string | null
): Promise<void> {
  const product = await tx.product.findFirst({
    where: { tenantId, id: productId },
    select: {
      status: true,
      hasVariants: true,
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

  if (variantId !== null) {
    if (!product.hasVariants) {
      productError('PRODUCT_VARIANTS_NOT_ALLOWED')
    }
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId,
        productId,
        id: variantId,
        status: { not: 'ARCHIVED' }
      },
      select: { id: true }
    })
    if (!variant) productError('PRODUCT_VARIANT_NOT_FOUND')
  }
}

async function clearPrimary(
  tx: Tx,
  tenantId: string,
  productId: string,
  variantId: string | null,
  exceptId?: string
): Promise<void> {
  await tx.productBarcode.updateMany({
    where: {
      tenantId,
      productId,
      productVariantId: variantId,
      isPrimary: true,
      status: 'ACTIVE',
      ...(exceptId ? { id: { not: exceptId } } : {})
    },
    data: {
      isPrimary: false,
      version: { increment: 1 }
    }
  })
}

function dataOf(request: ProductBarcodeValues) {
  return {
    value: request.value.trim(),
    normalizedValue: normalizeProductBarcode(request.value),
    format: request.format,
    label: request.label?.trim() ?? null,
    description: request.description?.trim() ?? null,
    isPrimary: request.isPrimary,
    isInternal: request.isInternal,
    isSupplierAssigned: request.isSupplierAssigned,
    sortOrder: request.sortOrder
  }
}

async function read(
  tenantId: string,
  productId: string,
  barcodeId: string
): Promise<ProductBarcodeRecord> {
  const db = await connectDatabase()
  const row = await db.productBarcode.findFirst({
    where: {
      tenantId,
      productId,
      id: barcodeId
    }
  })
  if (!row) productError('PRODUCT_BARCODE_NOT_FOUND')
  return toRecord(row)
}

export class ProductsBarcodesService {
  async list(
    context: RpcContext,
    request: ProductChildListRequest
  ): Promise<ProductChildListResult<ProductBarcodeRecord>> {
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
        id: request.productId,
        tenantId: actor.tenantId
      },
      select: { id: true }
    })
    if (!parent) productError('PRODUCT_NOT_FOUND')

    const where = {
      tenantId: actor.tenantId,
      productId: request.productId
    }
    const [rows, total] = await Promise.all([
      db.productBarcode.findMany({
        where,
        orderBy: [
          { isPrimary: 'desc' },
          { sortOrder: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.productBarcode.count({ where })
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
    request: CreateProductBarcodeRequest
  ): Promise<ProductBarcodeRecord> {
    if (!isCreateProductBarcodeRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.BARCODES_MANAGE
    )
    const db = await connectDatabase()

    try {
      const id = await db.$transaction(async (tx) => {
        await ensureTarget(
          tx,
          actor.tenantId,
          request.productId,
          request.productVariantId
        )
        if (request.isPrimary) {
          await clearPrimary(
            tx,
            actor.tenantId,
            request.productId,
            request.productVariantId
          )
        }
        const row = await tx.productBarcode.create({
          data: {
            tenantId: actor.tenantId,
            productId: request.productId,
            productVariantId: request.productVariantId,
            ...dataOf(request),
            status: 'ACTIVE',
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
    request: UpdateProductBarcodeRequest
  ): Promise<ProductBarcodeRecord> {
    if (!isUpdateProductBarcodeRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.BARCODES_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productBarcode.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.barcodeId
          }
        })
        if (!current) productError('PRODUCT_BARCODE_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }
        await ensureTarget(
          tx,
          actor.tenantId,
          request.productId,
          current.productVariantId
        )

        if (request.isPrimary && current.status === 'ACTIVE') {
          await clearPrimary(
            tx,
            actor.tenantId,
            request.productId,
            current.productVariantId,
            current.id
          )
        }

        const updated = await tx.productBarcode.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.barcodeId,
            version: request.version,
            status: { not: 'ARCHIVED' }
          },
          data: {
            ...dataOf(request),
            isPrimary:
              current.status === 'ACTIVE'
                ? request.isPrimary
                : false,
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
        request.barcodeId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeProductBarcodeStatusRequest
  ): Promise<ProductBarcodeRecord> {
    if (!isChangeProductBarcodeStatusRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.BARCODES_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productBarcode.findFirst({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.barcodeId
          }
        })
        if (!current) productError('PRODUCT_BARCODE_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }
        if (current.status === request.status) return

        await ensureTarget(
          tx,
          actor.tenantId,
          request.productId,
          current.productVariantId
        )

        if (
          request.status === 'ACTIVE' &&
          current.isPrimary
        ) {
          await clearPrimary(
            tx,
            actor.tenantId,
            request.productId,
            current.productVariantId,
            current.id
          )
        }
        const updated = await tx.productBarcode.updateMany({
          where: {
            tenantId: actor.tenantId,
            productId: request.productId,
            id: request.barcodeId,
            version: request.version,
            status: current.status
          },
          data: {
            status: request.status,
            isPrimary:
              request.status === 'ACTIVE'
                ? current.isPrimary
                : false,
            archivedAt:
              request.status === 'ARCHIVED'
                ? new Date()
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
        request.barcodeId
      )
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsBarcodesService =
  new ProductsBarcodesService()