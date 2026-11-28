// src/main/modules/pricing/pricing.items.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  PRICING_METHODS,
  isPriceListItemListRequest,
  isCreatePriceListItemRequest,
  isUpdatePriceListItemRequest,
  isChangePriceListItemStatusRequest
} from '../../../shared/contracts/pricing'

import {
  REGISTER_PRICE_ITEM,
  isRegisterPriceItemRequest
} from '../../../shared/contracts/price-item-entry'

import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingItemsService } from './pricing.items.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: REGISTER_PRICE_ITEM,
    access: 'session',
    policy: PRICING_PERMISSIONS.ITEMS_MANAGE,
    validate: isRegisterPriceItemRequest,
    handle: (context, request) =>
      pricingItemsService.register(context, request)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.ITEMS_LIST,
    access: 'session',
    policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceListItemListRequest,
    handle: (context, request) =>
      pricingItemsService.list(context, request)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.ITEMS_CREATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.ITEMS_MANAGE,
    validate: isCreatePriceListItemRequest,
    handle: (context, request) =>
      pricingItemsService.create(context, request)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.ITEMS_UPDATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.ITEMS_MANAGE,
    validate: isUpdatePriceListItemRequest,
    handle: (context, request) =>
      pricingItemsService.update(context, request)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.ITEMS_STATUS,
    access: 'session',
    policy: PRICING_PERMISSIONS.ITEMS_MANAGE,
    validate: isChangePriceListItemStatusRequest,
    handle: (context, request) =>
      pricingItemsService.changeStatus(context, request)
  })
]

export default operations