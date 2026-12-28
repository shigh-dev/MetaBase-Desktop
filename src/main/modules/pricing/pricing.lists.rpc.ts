// src/main/modules/pricing/pricing.lists.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  PRICING_METHODS,
  isChangePriceListStatusRequest,
  isCreatePriceListRequest,
  isDeletePriceListRequest,
  isCustomPriceListTypesRequest,
  isPriceListIdRequest,
  isPriceListListRequest,
  isUpdatePriceListRequest
} from '../../../shared/contracts/pricing'

import {
  REGISTER_PRICE_LIST,
  isRegisterPriceListRequest
} from '../../../shared/contracts/price-list-registration'

import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingListsService } from './pricing.lists.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRICING_METHODS.LISTS_DELETE,
    access: 'session',
    policy: PRICING_PERMISSIONS.LISTS_MANAGE,
    validate: isDeletePriceListRequest,
    handle: (context, payload) => pricingListsService.delete(context, payload)
  }),
  defineRpcOperation({
    method: PRICING_METHODS.LISTS_CUSTOM_TYPES,
    access: 'session',
    policy: PRICING_PERMISSIONS.VIEW,
    validate: isCustomPriceListTypesRequest,
    handle: (context) => pricingListsService.customTypes(context)
  }),
  defineRpcOperation({
    method: REGISTER_PRICE_LIST,
    access: 'session',
    policy: PRICING_PERMISSIONS.LISTS_MANAGE,
    validate: isRegisterPriceListRequest,
    handle: (context, payload) =>
      pricingListsService.register(context, payload)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.LISTS_LIST,
    access: 'session',
    policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceListListRequest,
    handle: (context, payload) =>
      pricingListsService.list(context, payload)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.LISTS_GET,
    access: 'session',
    policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceListIdRequest,
    handle: (context, payload) =>
      pricingListsService.get(context, payload)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.LISTS_CREATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.LISTS_MANAGE,
    validate: isCreatePriceListRequest,
    handle: (context, payload) =>
      pricingListsService.create(context, payload)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.LISTS_UPDATE,
    access: 'session',
    policy: PRICING_PERMISSIONS.LISTS_MANAGE,
    validate: isUpdatePriceListRequest,
    handle: (context, payload) =>
      pricingListsService.update(context, payload)
  }),

  defineRpcOperation({
    method: PRICING_METHODS.LISTS_STATUS,
    access: 'session',
    policy: PRICING_PERMISSIONS.LISTS_MANAGE,
    validate: isChangePriceListStatusRequest,
    handle: (context, payload) =>
      pricingListsService.changeStatus(context, payload)
  })
]

export default operations