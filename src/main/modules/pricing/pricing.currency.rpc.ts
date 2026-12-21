// src/main/modules/pricing/pricing.currency.rpc.ts

import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PRICING_METHODS,
  isCurrencyRatesRequest,
  isSetCurrencyRateRequest,
  isCreateCurrencyRequest,
  isCurrencyGetRequest,
  isCurrencyListRequest
} from '../../../shared/contracts/pricing'
import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingCurrencyService } from './pricing.currency.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRICING_METHODS.CURRENCIES_RATES,
    access: 'session',
    policy: PRICING_PERMISSIONS.CURRENCIES_VIEW,
    validate: isCurrencyRatesRequest,
    handle: (context, request) => pricingCurrencyService.rates(context, request)
  }),
  defineRpcOperation({
    method: PRICING_METHODS.CURRENCIES_SET_RATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.CURRENCIES_CREATE,
    validate: isSetCurrencyRateRequest,
    handle: (context, request) => pricingCurrencyService.setRate(context, request)
  }),
  defineRpcOperation({
    method: PRICING_METHODS.CURRENCIES_CREATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.CURRENCIES_CREATE,
    validate: isCreateCurrencyRequest,
    handle: (context, request) => pricingCurrencyService.create(context, request)
  }),
  defineRpcOperation({
    method: PRICING_METHODS.CURRENCIES_LIST,
    access: 'session',
    policy: PRICING_PERMISSIONS.CURRENCIES_VIEW,
    validate: isCurrencyListRequest,
    handle: (context, request) =>
      pricingCurrencyService.list(context, request)
  }),
  defineRpcOperation({
    method: PRICING_METHODS.CURRENCIES_GET,
    access: 'session',
    policy: PRICING_PERMISSIONS.CURRENCIES_VIEW,
    validate: isCurrencyGetRequest,
    handle: (context, request) =>
      pricingCurrencyService.get(context, request)
  })
]

export default operations
