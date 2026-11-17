// src/main/modules/pricing/pricing.quote.service.ts
// Server-authoritative, informational subtotal quote; tax is Stage H.

import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPriceQuoteRequest } from '../../../shared/contracts/pricing'
import type {
  PriceQuoteRequest,
  PriceQuoteResult
} from '../../../shared/contracts/pricing'
import { MoneyCalculationError } from '../../platform/money/rounding'
import { resolvePriceQuote } from './pricing.resolver'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

class PricingQuoteService {
  async calculate(
    context: RpcContext,
    request: PriceQuoteRequest
  ): Promise<PriceQuoteResult | null> {
    if (!isPriceQuoteRequest(request)) invalid()
    if (context.principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const tenantId = context.principal.tenantId
    const db = await connectDatabase()

    // An explicit list must be tenant-owned. The legal-entity context must
    // match its scope; the client cannot force a foreign entity or tenant.
    if (request.priceListId) {
      const list = await db.priceList.findFirst({
        where: { id: request.priceListId, tenantId },
        select: { legalEntityId: true }
      })
      if (!list) invalid()
      if (list.legalEntityId !== null &&
          list.legalEntityId !== (request.legalEntityId ?? null)) {
        invalid()
      }
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.QUOTE,
      request.legalEntityId
    )

    // The resolver reads all matching records in the same read transaction.
    // No client-supplied totals or tax values are used.
    try {
      return await db.$transaction((tx) =>
        resolvePriceQuote(tx, tenantId, request)
      )
    } catch (error: unknown) {
      if (error instanceof MoneyCalculationError || error instanceof RangeError) {
        invalid()
      }
      throw error
    }
  }
}

export const pricingQuoteService = new PricingQuoteService()
