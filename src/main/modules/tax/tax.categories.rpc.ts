// src/main/modules/tax/tax.categories.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  TAX_METHODS,
  isTaxCategoryListRequest,
  isTaxCategoryIdRequest,
  isCreateTaxCategoryRequest,
  isUpdateTaxCategoryRequest,
  isChangeTaxCategoryStatusRequest
} from '../../../shared/contracts/tax'

import {
  REGISTER_TAX_CATEGORY,
  isRegisterTaxCategoryRequest
} from '../../../shared/contracts/tax-entry'

import { TAX_PERMISSIONS } from './tax.permissions'
import { taxCategoriesService } from './tax.categories.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: REGISTER_TAX_CATEGORY,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_MANAGE,
    validate: isRegisterTaxCategoryRequest,
    handle: (context, request) => taxCategoriesService.register(context, request)
  }),
  defineRpcOperation({
    method: TAX_METHODS.CATEGORIES_LIST,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_VIEW,
    validate: isTaxCategoryListRequest,
    handle: (context, request) => taxCategoriesService.list(context, request)
  }),
  defineRpcOperation({
    method: TAX_METHODS.CATEGORIES_GET,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_VIEW,
    validate: isTaxCategoryIdRequest,
    handle: (context, request) => taxCategoriesService.get(context, request)
  }),
  defineRpcOperation({
    method: TAX_METHODS.CATEGORIES_CREATE,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_MANAGE,
    validate: isCreateTaxCategoryRequest,
    handle: (context, request) => taxCategoriesService.create(context, request)
  }),
  defineRpcOperation({
    method: TAX_METHODS.CATEGORIES_UPDATE,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_MANAGE,
    validate: isUpdateTaxCategoryRequest,
    handle: (context, request) => taxCategoriesService.update(context, request)
  }),
  defineRpcOperation({
    method: TAX_METHODS.CATEGORIES_STATUS,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_MANAGE,
    validate: isChangeTaxCategoryStatusRequest,
    handle: (context, request) => taxCategoriesService.changeStatus(context, request)
  })
]

export default operations