// src/main/modules/pricing/pricing.fiscal.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import { isProductFiscalPreviewRequest } from '../../../shared/contracts/product-fiscal'

import type {
  ProductFiscalPreviewRequest,
  ProductFiscalPreviewResult
} from '../../../shared/contracts/product-fiscal'

import type { TaxCalculateRequest } from '../../../shared/contracts/tax'

import { isTaxCalculateRequest } from '../../../shared/contracts/tax'

import { MoneyCalculationError } from '../../platform/money/rounding'

import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

import { resolvePriceQuote } from './pricing.resolver'

import { authorizeTaxOperation, TAX_PERMISSIONS } from '../tax/tax.permissions'

import { calculateTaxInTransaction } from '../tax/tax.calculator'

class PricingFiscalService {
  async preview(
    context: RpcContext,
    request: ProductFiscalPreviewRequest
  ): Promise<ProductFiscalPreviewResult> {
    if (!isProductFiscalPreviewRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const pricingActor = await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.QUOTE,
      request.quote.legalEntityId
    )

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)

    if (pricingActor.tenantId !== actor.tenantId) {
      throw new RpcFault('ACCESS_DENIED')
    }

    const tenantId = actor.tenantId
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Prisma.TransactionClient): Promise<ProductFiscalPreviewResult> => {
          if (request.quote.priceListId) {
            const list = await tx.priceList.findFirst({
              where: {
                tenantId,
                id: request.quote.priceListId
              },
              select: {
                legalEntityId: true
              }
            })

            if (
              !list ||
              (list.legalEntityId !== null &&
                list.legalEntityId !== (request.quote.legalEntityId ?? null))
            ) {
              throw new RpcFault('INVALID_PAYLOAD')
            }
          }

          const price = await resolvePriceQuote(tx, tenantId, request.quote)

          if (price === null) {
            return {
              status: 'NO_PRICE',
              price: null,
              tax: null,
              taxCategoryId: null,
              previewOnly: true
            }
          }

          const [product, selectedList] = await Promise.all([
            tx.product.findFirst({
              where: {
                tenantId,
                id: price.productId,
                status: 'ACTIVE',
                archivedAt: null
              },
              select: {
                taxCategoryId: true
              }
            }),

            tx.priceList.findFirst({
              where: {
                tenantId,
                id: price.priceListId,
                status: 'ACTIVE',
                archivedAt: null
              },
              select: {
                type: true
              }
            })
          ])

          if (
            !product ||
            !selectedList ||
            (selectedList.type === 'PURCHASE_REFERENCE') !==
              (request.tax.transactionType === 'PURCHASE')
          ) {
            throw new RpcFault('INVALID_REQUEST')
          }

          const taxInput: TaxCalculateRequest = {
            productId: price.productId,
            partyId: request.tax.partyId,

            legalEntityId: request.quote.legalEntityId ?? null,

            currencyCode: price.currencyCode,
            amountMinor: price.subtotalMinor,
            quantityScaled: price.quantityScaled,
            quantityScale: price.quantityScale,
            at: price.effectiveAt,

            transactionType: request.tax.transactionType,

            movement: request.tax.movement,
            countryCode: request.tax.countryCode,
            regionCode: request.tax.regionCode,
            cityCode: request.tax.cityCode,

            jurisdictionCode: request.tax.jurisdictionCode,

            priceTaxIncluded: price.taxIncluded
          }

          if (!isTaxCalculateRequest(taxInput)) {
            throw new RpcFault('INVALID_REQUEST')
          }

          const tax = await calculateTaxInTransaction(tx, tenantId, taxInput, request.quote.unitId)

          if (tax.currencyMinorUnits !== price.currencyMinorUnits) {
            throw new RpcFault('CONFLICT')
          }

          if (product.taxCategoryId === null) {
            return {
              status: 'NO_TAX_CATEGORY',
              price,
              tax: null,
              taxCategoryId: null,
              previewOnly: true
            }
          }

          return {
            status: tax.status,
            price,
            tax,
            taxCategoryId: product.taxCategoryId,
            previewOnly: true
          }
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error

      if (error instanceof MoneyCalculationError || error instanceof RangeError) {
        throw new RpcFault('INVALID_REQUEST')
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)
      ) {
        throw new RpcFault('CONFLICT')
      }

      throw error
    }
  }
}

export const pricingFiscalService = new PricingFiscalService()
