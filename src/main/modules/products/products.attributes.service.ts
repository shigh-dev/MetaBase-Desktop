// src/main/modules/products/products.attributes.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductAttributeListRequest,
  isCreateProductAttributeRequest,
  isUpdateProductAttributeRequest,
  isChangeProductAttributeStatusRequest
} from '../../../shared/contracts/product-details'
import type {
  ProductAttributeListRequest,
  ProductAttributeRecord,
  ProductDetailListResult,
  ProductAttributeOption,
  CreateProductAttributeRequest,
  UpdateProductAttributeRequest,
  ChangeProductAttributeStatusRequest
} from '../../../shared/contracts/product-details'
import {
  normalizeProductName
} from '../../../shared/contracts/products'
import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'
import {
  productError,
  handleProductWriteError
} from './products.service'

const include = {
  _count: {
    select: { values: true }
  }
} as const

type AttributeRow = Prisma.ProductAttributeGetPayload<{
  include: typeof include
}>

function parseOptions(value: Prisma.JsonValue | null):
  ProductAttributeOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof item.key === 'string' &&
      typeof item.label === 'string'
    ) {
      return [{ key: item.key, label: item.label }]
    }
    return []
  })
}

function toRecord(row: AttributeRow): ProductAttributeRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    code: row.code,
    name: row.name,
    description: row.description,
    helpText: row.helpText,
    dataType: row.dataType,
    scope: row.scope,
    status: row.status,
    isRequired: row.isRequired,
    isVariantDefining: row.isVariantDefining,
    isFilterable: row.isFilterable,
    isSearchable: row.isSearchable,
    isVisibleOnInvoice: row.isVisibleOnInvoice,
    allowMultipleValues: row.allowMultipleValues,
    allowCustomOption: row.allowCustomOption,
    decimalScale: row.decimalScale,
    minLength: row.minLength,
    maxLength: row.maxLength,
    optionValues: parseOptions(row.optionValues),
    attributeGroupKey: row.attributeGroupKey,
    sortOrder: row.sortOrder,
    valueCount: row._count.values,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function dataOf(request: CreateProductAttributeRequest) {
  return {
    code: request.code,
    name: request.name.trim(),
    description: request.description?.trim() ?? null,
    helpText: request.helpText?.trim() ?? null,
    dataType: request.dataType,
    scope: request.scope,
    isRequired: request.isRequired,
    isVariantDefining: request.isVariantDefining,
    isFilterable: request.isFilterable,
    isSearchable: request.isSearchable,
    isVisibleOnInvoice: request.isVisibleOnInvoice,
    allowMultipleValues: request.allowMultipleValues,
    allowCustomOption: request.allowCustomOption,
    decimalScale: request.decimalScale,
    minLength: request.minLength,
    maxLength: request.maxLength,
    optionValues: request.optionValues.map((option) => ({
      key: option.key,
      label: option.label
    })),
    attributeGroupKey: request.attributeGroupKey,
    sortOrder: request.sortOrder
  }
}

async function read(
  tenantId: string,
  attributeId: string
): Promise<ProductAttributeRecord> {
  const db = await connectDatabase()
  const row = await db.productAttribute.findFirst({
    where: { tenantId, id: attributeId },
    include
  })
  if (!row) productError('PRODUCT_ATTRIBUTE_NOT_FOUND')
  return toRecord(row)
}

export class ProductsAttributesService {
  async list(
    context: RpcContext,
    request: ProductAttributeListRequest
  ): Promise<ProductDetailListResult<ProductAttributeRecord>> {
    if (!isProductAttributeListRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )
    const db = await connectDatabase()
    const search = request.search?.trim()
    const where: Prisma.ProductAttributeWhereInput = {
      tenantId: actor.tenantId,
      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {}),
      ...(search ? {
        OR: [
          { code: { contains: search.toUpperCase() } },
          { name: { contains: search } }
        ]
      } : {})
    }

    const [items, total] = await Promise.all([
      db.productAttribute.findMany({
        where,
        include,
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.productAttribute.count({ where })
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
    request: CreateProductAttributeRequest
  ): Promise<ProductAttributeRecord> {
    if (!isCreateProductAttributeRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE
    )
    const db = await connectDatabase()

    try {
      const row = await db.productAttribute.create({
        data: {
          tenantId: actor.tenantId,
          ...dataOf(request),
          status: 'DRAFT',
          createdById: actor.userId,
          updatedById: actor.userId
        },
        select: { id: true }
      })
      return read(actor.tenantId, row.id)
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateProductAttributeRequest
  ): Promise<ProductAttributeRecord> {
    if (!isUpdateProductAttributeRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productAttribute.findFirst({
          where: {
            tenantId: actor.tenantId,
            id: request.attributeId
          },
          include
        })
        if (!current) productError('PRODUCT_ATTRIBUTE_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }

        if (
          current._count.values > 0 &&
          (
            current.code !== request.code ||
            current.dataType !== request.dataType ||
            current.scope !== request.scope ||
            current.decimalScale !== request.decimalScale ||
            current.allowMultipleValues !==
              request.allowMultipleValues ||
            current.allowCustomOption !== request.allowCustomOption ||
            JSON.stringify(parseOptions(current.optionValues)) !==
              JSON.stringify(request.optionValues)
          )
        ) {
          productError('PRODUCT_ATTRIBUTE_SCHEMA_IN_USE')
        }

        const updated = await tx.productAttribute.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: current.id,
            version: request.version,
            status: { not: 'ARCHIVED' }
          },
          data: {
            ...dataOf(request),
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
      return read(actor.tenantId, request.attributeId)
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeProductAttributeStatusRequest
  ): Promise<ProductAttributeRecord> {
    if (!isChangeProductAttributeStatusRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE
    )
    const db = await connectDatabase()

    try {
      await db.$transaction(async (tx) => {
        const current = await tx.productAttribute.findFirst({
          where: {
            tenantId: actor.tenantId,
            id: request.attributeId
          },
          include
        })
        if (!current) productError('PRODUCT_ATTRIBUTE_NOT_FOUND')
        if (current.version !== request.version) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        if (current.status === 'ARCHIVED') {
          productError('PRODUCT_READ_ONLY')
        }
        if (current.status === request.status) return
        if (
          current.status === 'DRAFT' &&
          request.status === 'DISABLED'
        ) {
          productError('PRODUCT_STATUS_TRANSITION_INVALID')
        }
        if (
          request.status === 'ARCHIVED' &&
          current._count.values > 0
        ) {
          productError('PRODUCT_ATTRIBUTE_IN_USE')
        }

        const now = new Date()
        const updated = await tx.productAttribute.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: current.id,
            version: request.version,
            status: current.status
          },
          data: {
            status: request.status,
            activatedAt:
              request.status === 'ACTIVE' ? now : undefined,
            disabledAt:
              request.status === 'DISABLED' ? now : undefined,
            archivedAt:
              request.status === 'ARCHIVED' ? now : undefined,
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
      return read(actor.tenantId, request.attributeId)
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsAttributesService =
  new ProductsAttributesService()