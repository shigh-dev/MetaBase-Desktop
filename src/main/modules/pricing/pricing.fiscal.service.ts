import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductFiscalPreviewRequest
} from '../../../shared/contracts/product-fiscal'
import type {
  ProductFiscalPreviewRequest,
  ProductFiscalPreviewResult
} from '../../../shared/contracts/product-fiscal'
import type { TaxCalculateRequest } from '../../../shared/contracts/tax'
import { isTaxCalculateRequest } from '../../../shared/contracts/tax'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingQuoteService } from './pricing.quote.service'
import { authorizeTaxOperation, TAX_PERMISSIONS } from '../tax/tax.permissions'
import { taxCalculator } from '../tax/tax.calculator'

class PricingFiscalService {
  async preview(
    context: RpcContext,
    request: ProductFiscalPreviewRequest
  ): Promise<ProductFiscalPreviewResult> {
    if (!isProductFiscalPreviewRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    await authorizePricingOperation(context, PRICING_PERMISSIONS.QUOTE, request.quote.legalEntityId)
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)
    const price = await pricingQuoteService.calculate(context, request.quote)

    if (price === null) {
      return {
        status: 'NO_PRICE',
        price: null,
        tax: null,
        taxCategoryId: null,
        previewOnly: true
      }
    }

    const db = await connectDatabase()
    const [product, selectedList] = await Promise.all([
      db.product.findFirst({
        where: { tenantId: actor.tenantId, id: request.quote.productId, status: 'ACTIVE' },
        select: { taxCategoryId: true, baseUnitId: true }
      }),
      db.priceList.findFirst({
        where: { tenantId: actor.tenantId, id: price.priceListId },
        select: { type: true }
      })
    ])

    if (!product || !selectedList) throw new RpcFault('INVALID_REQUEST')

    const isPurchase = selectedList.type === 'PURCHASE_REFERENCE'
    if (isPurchase !== (request.tax.transactionType === 'PURCHASE')) {
      throw new RpcFault('INVALID_REQUEST')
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

    const fixedPerUnitRate = await db.taxRate.findFirst({
      where: {
        tenantId: actor.tenantId,
        status: 'ACTIVE',
        calculation: 'FIXED_PER_UNIT',
        taxRule: {
          tenantId: actor.tenantId,
          taxCategoryId: product.taxCategoryId,
          status: 'ACTIVE'
        }
      },
      select: { id: true }
    })
    if (fixedPerUnitRate &&
        (!product.baseUnitId || request.quote.unitId !== product.baseUnitId)) {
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

    if (!isTaxCalculateRequest(taxInput)) throw new RpcFault('INVALID_REQUEST')
    const tax = await taxCalculator.calculate(context, taxInput)
    return {
      status: tax.status,
      price,
      tax,
      taxCategoryId: product.taxCategoryId,
      previewOnly: true
    }
  }
}

export const pricingFiscalService = new PricingFiscalService()
