// src/main/modules/products/products.attribute-values.service.ts

import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductDetailListRequest,
  isSaveProductAttributeValueRequest,
  isArchiveProductAttributeValueRequest
} from '../../../shared/contracts/product-details'
import type {
  ProductDetailListRequest,
  ProductDetailListResult,
  ProductAttributeInputValue,
  ProductAttributeValueRecord,
  SaveProductAttributeValueRequest,
  ArchiveProductAttributeValueRequest
} from '../../../shared/contracts/product-details'
import { normalizeProductName } from
  '../../../shared/contracts/products'
import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'
import {
  productError,
  handleProductWriteError
} from './products.service'

type Tx = Prisma.TransactionClient

const MAX_INT = (2n ** 63n) - 1n
const MIN_INT = -(2n ** 63n)

const include = {
  attribute: {
    select: {
      dataType: true,
      decimalScale: true
    }
  }
} as const

type ValueRow = Prisma.ProductAttributeValueGetPayload<{
  include: typeof include
}>

function checkInt64(value: bigint): bigint {
  if (value < MIN_INT || value > MAX_INT) {
    productError('PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE')
  }
  return value
}

function scaleDecimal(
  value: string,
  scale: number
): bigint {
  const negative = value.startsWith('-')
  const normalized = negative ? value.slice(1) : value
  const [whole, fraction = ''] = normalized.split('.')

  if (fraction.length > scale) {
    productError('PRODUCT_ATTRIBUTE_DECIMAL_PRECISION')
  }

  const scaled = BigInt(whole) * (10n ** BigInt(scale)) +
    BigInt(fraction.padEnd(scale, '0') || '0')

  return checkInt64(negative ? -scaled : scaled)
}

function unscaleDecimal(
  value: bigint,
  scale: number
): string {
  if (scale === 0) return value.toString()
  const negative = value < 0n
  const abs = negative ? -value : value
  const factor = 10n ** BigInt(scale)
  const fractional = (abs % factor)
    .toString()
    .padStart(scale, '0')
    .replace(/0+$/, '')
  return `${negative ? '-' : ''}${abs / factor}${
    fractional ? `.${fractional}` : ''
  }`
}

function decodeValue(row: ValueRow): ProductAttributeInputValue {
  switch (row.attribute.dataType) {
    case 'TEXT':
      return { text: row.valueText ?? '' }
    case 'INTEGER':
      return { integer: row.valueInteger?.toString() ?? '0' }
    case 'DECIMAL':
      return {
        decimal: unscaleDecimal(
          row.valueDecimalScaled ?? 0n,
          row.attribute.decimalScale
        )
      }
    case 'BOOLEAN':
      return { boolean: row.valueBoolean ?? false }
    case 'DATE':
      return {
        date: row.valueDate?.toISOString().slice(0, 10) ?? ''
      }
    case 'DATETIME':
      return {
        dateTime: row.valueDateTime?.toISOString() ?? ''
      }
    case 'SINGLE_SELECT':
      return { optionKey: row.selectedOptionKey ?? '' }
    case 'MULTI_SELECT': {
      const source = row.valueJson
      const entries = (
        source &&
        typeof source === 'object' &&
        !Array.isArray(source) &&
        Array.isArray(source.optionKeys)
      ) ? source.optionKeys : []
      return {
        optionKeys: entries.filter(
          (v): v is string => typeof v === 'string'
        )
      }
    }
    case 'JSON':
      return { json: row.valueJson }
  }
}

function toRecord(row: ValueRow): ProductAttributeValueRecord {
  return {
    id: row.id,
    productId: row.productId,
    productVariantId: row.productVariantId,
    attributeId: row.attributeId,
    status: row.status,
    value: decodeValue(row),
    version: row.version,
    updatedAt: row.updatedAt.toISOString()
  }
}

type FieldData = {
  valueText: string | null
  valueTextNormalized: string | null
  valueInteger: bigint | null
  valueDecimalScaled: bigint | null
  valueBoolean: boolean | null
  valueDate: Date | null
  valueDateTime: Date | null
  valueJson: Prisma.InputJsonValue |
    typeof Prisma.DbNull | typeof Prisma.JsonNull
  selectedOptionKey: string | null
  valueFingerprint: string
  lastValidatedAt: Date
  validationErrorCode: null
}

function validateAndPrepare(
  definition: {
    dataType: ProductAttributeValueRecord['value'] extends never
      ? never
      : string
    decimalScale: number
    minLength: number | null
    maxLength: number | null
    minimumInteger: bigint | null
    maximumInteger: bigint | null
    minimumDecimalScaled: bigint | null
    maximumDecimalScaled: bigint | null
    optionValues: Prisma.JsonValue | null
    allowCustomOption: boolean
  },
  value: ProductAttributeInputValue
): FieldData {
  const key = Object.keys(value)[0]
  const raw = (value as Record<string, unknown>)[key]
  const now = new Date()

  const data: FieldData = {
    valueText: null,
    valueTextNormalized: null,
    valueInteger: null,
    valueDecimalScaled: null,
    valueBoolean: null,
    valueDate: null,
    valueDateTime: null,
    valueJson: Prisma.DbNull,
    selectedOptionKey: null,
    valueFingerprint: '',
    lastValidatedAt: now,
    validationErrorCode: null
  }

  const expected: Record<string, string> = {
    TEXT: 'text',
    INTEGER: 'integer',
    DECIMAL: 'decimal',
    BOOLEAN: 'boolean',
    DATE: 'date',
    DATETIME: 'dateTime',
    SINGLE_SELECT: 'optionKey',
    MULTI_SELECT: 'optionKeys',
    JSON: 'json'
  }

  if (expected[definition.dataType] !== key) {
    productError('PRODUCT_ATTRIBUTE_TYPE_MISMATCH')
  }

  const options = Array.isArray(definition.optionValues)
    ? definition.optionValues
    : []
  const knownOptions = new Set(
    options.flatMap((entry) =>
      entry &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      typeof entry.key === 'string'
        ? [entry.key]
        : []
    )
  )

  switch (key) {
    case 'text': {
      const text = (raw as string).trim()
      if (
        (definition.minLength !== null &&
          text.length < definition.minLength) ||
        (definition.maxLength !== null &&
          text.length > definition.maxLength)
      ) {
        productError('PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE')
      }
      data.valueText = text
      data.valueTextNormalized = normalizeProductName(text)
      break
    }
    case 'integer': {
      const n = checkInt64(BigInt(raw as string))
      if (
        (definition.minimumInteger !== null &&
          n < definition.minimumInteger) ||
        (definition.maximumInteger !== null &&
          n > definition.maximumInteger)
      ) {
        productError('PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE')
      }
      data.valueInteger = n
      break
    }
    case 'decimal': {
      const n = scaleDecimal(
        raw as string,
        definition.decimalScale
      )
      if (
        (definition.minimumDecimalScaled !== null &&
          n < definition.minimumDecimalScaled) ||
        (definition.maximumDecimalScaled !== null &&
          n > definition.maximumDecimalScaled)
      ) {
        productError('PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE')
      }
      data.valueDecimalScaled = n
      break
    }
    case 'boolean':
      data.valueBoolean = raw as boolean
      break
    case 'date': {
      const date = new Date(`${raw as string}T00:00:00.000Z`)
      if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== raw
      ) {
        productError('PRODUCT_ATTRIBUTE_DATE_INVALID')
      }
      data.valueDate = date
      break
    }
    case 'dateTime':
      data.valueDateTime = new Date(raw as string)
      break
    case 'optionKey': {
      const option = raw as string
      if (!knownOptions.has(option) &&
          !definition.allowCustomOption) {
        productError('PRODUCT_ATTRIBUTE_OPTION_INVALID')
      }
      data.selectedOptionKey = option
      break
    }
    case 'optionKeys': {
      const keys = raw as string[]
      if (
        keys.some(
          (option) =>
            !knownOptions.has(option) &&
            !definition.allowCustomOption
        )
      ) {
        productError('PRODUCT_ATTRIBUTE_OPTION_INVALID')
      }
      data.valueJson = { optionKeys: keys }
      break
    }
    case 'json':
      data.valueJson =
        raw === null
          ? Prisma.JsonNull
          : raw as Prisma.InputJsonValue
      break
    default:
      productError('PRODUCT_ATTRIBUTE_TYPE_MISMATCH')
  }

  data.valueFingerprint = createHash('sha256')
    .update(JSON.stringify({ key, value: raw }))
    .digest('hex')

  return data
}

async function requireTarget(
  tx: Tx,
  tenantId: string,
  productId: string,
  variantId: string | null
): Promise<void> {
  const product = await tx.product.findFirst({
    where: { tenantId, id: productId },
    select: { status: true, isSystemProtected: true }
  })
  if (!product) productError('PRODUCT_NOT_FOUND')
  if (product.status === 'ARCHIVED' ||
      product.isSystemProtected) {
    productError('PRODUCT_READ_ONLY')
  }
  if (variantId !== null) {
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

export class ProductsAttributeValuesService {
  async list(
    context: RpcContext,
    request: ProductDetailListRequest
  ): Promise<ProductDetailListResult<ProductAttributeValueRecord>> {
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
      db.productAttributeValue.findMany({
        where,
        include,
        orderBy: [
          { updatedAt: 'desc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.productAttributeValue.count({ where })
    ])
    return {
      items: rows.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async save(
    context: RpcContext,
    request: SaveProductAttributeValueRequest
  ): Promise<ProductAttributeValueRecord> {
    if (!isSaveProductAttributeValueRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE
    )
    const db = await connectDatabase()

    try {
      const id = await db.$transaction(async (tx) => {
        await requireTarget(
          tx,
          actor.tenantId,
          request.productId,
          request.productVariantId
        )

        const definition = await tx.productAttribute.findFirst({
          where: {
            tenantId: actor.tenantId,
            id: request.attributeId,
            status: 'ACTIVE',
            archivedAt: null
          }
        })
        if (!definition) {
          productError('PRODUCT_ATTRIBUTE_NOT_ACTIVE')
        }

        if (
          (request.productVariantId === null &&
            definition.scope === 'VARIANT') ||
          (request.productVariantId !== null &&
            definition.scope === 'PRODUCT')
        ) {
          productError('PRODUCT_ATTRIBUTE_SCOPE_INVALID')
        }

        const data = validateAndPrepare(
          definition,
          request.value
        )

        const targetKey = request.productVariantId === null
          ? `PRODUCT:${request.productId}`
          : `VARIANT:${request.productVariantId}`

        const current = await tx.productAttributeValue.findUnique({
          where: {
            tenantId_attributeId_targetKey: {
              tenantId: actor.tenantId,
              attributeId: request.attributeId,
              targetKey
            }
          }
        })

        if (!current) {
          if (request.version !== null) {
            productError('PRODUCT_VERSION_CONFLICT')
          }
          const created = await tx.productAttributeValue.create({
            data: {
              tenantId: actor.tenantId,
              productId: request.productId,
              productVariantId: request.productVariantId,
              attributeId: request.attributeId,
              targetKey,
              ...data,
              status: 'ACTIVE',
              source: 'MANUAL',
              validationVersion:
                definition.validationSchemaVersion,
              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId,
              effectiveFrom: new Date()
            },
            select: { id: true }
          })
          return created.id
        }

        if (
          request.version === null ||
          current.version !== request.version ||
          current.productId !== request.productId ||
          current.productVariantId !== request.productVariantId
        ) {
          productError('PRODUCT_VERSION_CONFLICT')
        }

        const updated = await tx.productAttributeValue.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: current.id,
            productId: request.productId,
            version: request.version
          },
          data: {
            ...data,
            status: 'ACTIVE',
            archivedAt: null,
            supersededAt: null,
            effectiveFrom: new Date(),
            effectiveUntil: null,
            validationVersion:
              definition.validationSchemaVersion,
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })

        if (updated.count !== 1) {
          productError('PRODUCT_VERSION_CONFLICT')
        }
        return current.id
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })

      const row = await db.productAttributeValue.findFirst({
        where: {
          id,
          tenantId: actor.tenantId,
          productId: request.productId
        },
        include
      })
      if (!row) productError('PRODUCT_ATTRIBUTE_VALUE_NOT_FOUND')
      return toRecord(row)
    } catch (error) {
      handleProductWriteError(error)
    }
  }

  async archive(
    context: RpcContext,
    request: ArchiveProductAttributeValueRequest
  ): Promise<ProductAttributeValueRecord> {
    if (!isArchiveProductAttributeValueRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE
    )
    const db = await connectDatabase()

    try {
      const updated = await db.productAttributeValue.updateMany({
        where: {
          tenantId: actor.tenantId,
          productId: request.productId,
          id: request.attributeValueId,
          version: request.version,
          status: 'ACTIVE'
        },
        data: {
          status: 'ARCHIVED',
          archivedAt: new Date(),
          effectiveUntil: new Date(),
          updatedById: actor.userId,
          version: { increment: 1 }
        }
      })
      if (updated.count !== 1) {
        productError('PRODUCT_VERSION_CONFLICT')
      }
      const row = await db.productAttributeValue.findFirst({
        where: {
          tenantId: actor.tenantId,
          productId: request.productId,
          id: request.attributeValueId
        },
        include
      })
      if (!row) productError('PRODUCT_ATTRIBUTE_VALUE_NOT_FOUND')
      return toRecord(row)
    } catch (error) {
      handleProductWriteError(error)
    }
  }
}

export const productsAttributeValuesService =
  new ProductsAttributeValuesService()