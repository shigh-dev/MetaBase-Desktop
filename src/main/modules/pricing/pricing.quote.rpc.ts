// src/main/modules/pricing/pricing.quote.rpc.ts
// Automatically collected by the feature-local pricing.module.ts glob.

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PRICING_METHODS,
  isPriceQuoteRequest
} from '../../../shared/contracts/pricing'
import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingQuoteService } from './pricing.quote.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRICING_METHODS.QUOTE_CALCULATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.QUOTE,
    validate: isPriceQuoteRequest,
    handle: (context, request) => pricingQuoteService.calculate(context, request)
  })
]

export default operations
