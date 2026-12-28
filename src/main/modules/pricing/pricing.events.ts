// src/main/modules/pricing/pricing.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { PRICING_METHODS, isSetCurrencyRateRequest, isCreateCurrencyRequest, isDeletePriceListRequest, isDeletePriceListResult } from '../../../shared/contracts/pricing'
import { isCurrencyReference } from '../../../shared/contracts/currency-reference'
import { REGISTER_PRICE_LIST } from '../../../shared/contracts/price-list-registration'
import { REGISTER_PRICE_ITEM, isRegisterPriceItemRequest } from '../../../shared/contracts/price-item-entry'

function committed(result: unknown): boolean {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return false
  const row = result as Record<string, unknown>
  return typeof row.id === 'string' && row.id.length > 0 && typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) && row.version > 0 && typeof row.status === 'string'
}

const manifest: BusinessEventManifest = {
  id: 'pricing',
  rules: [{
    method: PRICING_METHODS.CURRENCIES_SET_RATE,
    topics: ['pricing.currencies'],
    didCommit: (result, payload) => isSetCurrencyRateRequest(payload) &&
      typeof result === 'object' && result !== null && 'changed' in result && result.changed === true &&
      'legalEntityId' in result && result.legalEntityId === payload.legalEntityId &&
      'currencyCode' in result && result.currencyCode === payload.currencyCode &&
      'rate' in result && result.rate === payload.rate
  }, {
    method: PRICING_METHODS.CURRENCIES_CREATE,
    topics: ['pricing.currencies'],
    didCommit: (result, payload) => isCreateCurrencyRequest(payload) && isCurrencyReference(result) &&
      result.code === payload.code && result.minorUnits === payload.minorUnits && result.status === 'ACTIVE' &&
      result.isCustom && !result.isIso4217 && result.version === 1
  }, {
    method: REGISTER_PRICE_ITEM,
    topics: ['pricing', 'products'],
    didCommit: (result, payload) => committed(result) && isRegisterPriceItemRequest(payload) &&
      (result as Record<string, unknown>).priceListId === payload.priceListId &&
      (result as Record<string, unknown>).productId === payload.productId &&
      (result as Record<string, unknown>).status === 'ACTIVE'
  }, {
    method: PRICING_METHODS.LISTS_DELETE,
    topics: ['pricing', 'products'],
    didCommit: (result, payload) => isDeletePriceListRequest(payload) &&
      isDeletePriceListResult(result) && result.priceListId === payload.priceListId &&
      result.deletedItemCount === payload.itemCount
  }, ...[PRICING_METHODS.LISTS_UPDATE, PRICING_METHODS.LISTS_STATUS].map(method => ({
    method, topics: ['pricing', 'products'], didCommit: committed
  })), ...[
    REGISTER_PRICE_LIST, PRICING_METHODS.LISTS_CREATE, PRICING_METHODS.ITEMS_CREATE,
    PRICING_METHODS.ITEMS_UPDATE, PRICING_METHODS.ITEMS_STATUS
  ].map(method => ({ method, topics: ['pricing'], didCommit: committed }))]
}

export default manifest
