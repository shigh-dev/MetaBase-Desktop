import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductFiscalGetRequest,
  isProductFiscalSetRequest
} from '../../../shared/contracts/product-fiscal'
import type {
  ProductFiscalGetRequest,
  ProductFiscalRecord,
  ProductFiscalSetRequest
} from '../../../shared/contracts/product-fiscal'
import { PRODUCT_PERMISSIONS } from '../products/products.permissions'
import { TAX_PERMISSIONS, authorizeTaxOperation } from './tax.permissions'

const productSelect = {
  id: true,
  code: true,
  name: true,
  status: true,
  version: true,
  isSystemProtected: true,
  taxCategoryId: true,
  taxCategory: { select: { code: true, name: true } }
} as const satisfies Prisma.ProductSelect

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>

function toRecord(row: ProductRow): ProductFiscalRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    status: row.status,
    version: row.version,
    isSystemProtected: row.isSystemProtected,
    taxCategoryId: row.taxCategoryId,
    taxCategoryCode: row.taxCategory?.code ?? null,
    taxCategoryName: row.taxCategory?.name ?? null
  }
}

async function authorizeProduct(context: RpcContext, code: string): Promise<void> {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )
  await authorizeFeatureOperation(context, code)
}

class TaxProductFiscalService {
  async get(context: RpcContext, request: ProductFiscalGetRequest): Promise<ProductFiscalRecord | null> {
    if (!isProductFiscalGetRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    await authorizeProduct(context, PRODUCT_PERMISSIONS.VIEW)
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.CATEGORIES_VIEW)
    const db = await connectDatabase()
    const product = await db.product.findFirst({
      where: { tenantId: actor.tenantId, id: request.productId },
      select: productSelect
    })
    return product ? toRecord(product) : null
  }

  async set(context: RpcContext, request: ProductFiscalSetRequest): Promise<ProductFiscalRecord> {
    if (!isProductFiscalSetRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    await authorizeProduct(context, PRODUCT_PERMISSIONS.MANAGE)
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.CATEGORIES_VIEW)
    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx) => {
        const product = await tx.product.findFirst({
          where: { tenantId: actor.tenantId, id: request.productId },
          select: productSelect
        })
        if (!product || product.isSystemProtected || product.status === 'ARCHIVED') {
          throw new RpcFault('INVALID_REQUEST')
        }
        if (product.version !== request.version) throw new RpcFault('INVALID_REQUEST')

        if (request.taxCategoryId !== null) {
          const category = await tx.taxCategory.findFirst({
            where: {
              tenantId: actor.tenantId,
              id: request.taxCategoryId,
              status: 'ACTIVE'
            },
            select: { id: true }
          })
          if (!category) throw new RpcFault('INVALID_REQUEST')
        }

        if (product.taxCategoryId === request.taxCategoryId) return toRecord(product)

        const updated = await tx.product.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: request.productId,
            version: request.version,
            isSystemProtected: false,
            status: { not: 'ARCHIVED' }
          },
          data: {
            taxCategoryId: request.taxCategoryId,
            version: { increment: 1 },
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          }
        })
        if (updated.count !== 1) throw new RpcFault('INVALID_REQUEST')
        const result = await tx.product.findFirst({
          where: { tenantId: actor.tenantId, id: request.productId },
          select: productSelect
        })
        if (!result) throw new RpcFault('INVALID_REQUEST')
        return toRecord(result)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)) {
        throw new RpcFault('INVALID_REQUEST')
      }
      throw error
    }
  }
}

export const taxProductFiscalService = new TaxProductFiscalService()
