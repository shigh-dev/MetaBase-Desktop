// src/main/modules/catalog/catalog.module.ts

import {
  CATALOG_METHODS,
  CATALOG_PERMISSIONS,
  isCatalogListRequest,
  isCatalogCategoryListRequest,
  isCatalogUnitListRequest,
  isCatalogIdRequest,
  isCatalogCategoryCreateRequest,
  isCatalogCategoryUpdateRequest,
  isCatalogCategoryDeleteRequest,
  isCatalogCategoryStatusRequest,
  isCatalogBrandCreateRequest,
  isCatalogBrandUpdateRequest,
  isCatalogUnitCreateRequest,
  isCatalogUnitUpdateRequest,
  isCatalogStatusRequest,
  isCatalogUnitVisibilityRequest, isCatalogUnitDeleteRequest,
  isCatalogCodePreviewRequest
} from '../../../shared/contracts/catalog'

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { catalogCategoriesService } from './catalog.categories.service'
import { catalogBrandsService } from './catalog.brands.service'
import { catalogUnitsService } from './catalog.units.service'

export default defineBackendModule({
  id: 'catalog',

  operations: [
    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_LIST,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogCategoryListRequest,
      handle: (context, payload) => catalogCategoriesService.list(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_GET,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogIdRequest,
      handle: (context, payload) => catalogCategoriesService.get(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_CREATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
      validate: isCatalogCategoryCreateRequest,
      handle: (context, payload) => catalogCategoriesService.create(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_UPDATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
      validate: isCatalogCategoryUpdateRequest,
      handle: (context, payload) => catalogCategoriesService.update(context, payload)
    }),
    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_DELETE_PREVIEW,
      access: 'session',
      policy: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
      validate: isCatalogIdRequest,
      handle: (context, payload) => catalogCategoriesService.deletePreview(context, payload)
    }),
    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_DELETE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
      validate: isCatalogCategoryDeleteRequest,
      handle: (context, payload) => catalogCategoriesService.delete(context, payload)
    }),
    defineRpcOperation({
      method: CATALOG_METHODS.CATEGORIES_STATUS,
      access: 'session',
      policy: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
      validate: isCatalogCategoryStatusRequest,
      handle: (context, payload) => catalogCategoriesService.changeStatus(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_LIST,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogListRequest,
      handle: (context, payload) => catalogBrandsService.list(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_GET,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogIdRequest,
      handle: (context, payload) => catalogBrandsService.get(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_NEXT_CODE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.BRANDS_MANAGE,
      validate: isCatalogCodePreviewRequest,
      handle: (context) => catalogBrandsService.nextCode(context)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_CREATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.BRANDS_MANAGE,
      validate: isCatalogBrandCreateRequest,
      handle: (context, payload) => catalogBrandsService.create(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_UPDATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.BRANDS_MANAGE,
      validate: isCatalogBrandUpdateRequest,
      handle: (context, payload) => catalogBrandsService.update(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.BRANDS_STATUS,
      access: 'session',
      policy: CATALOG_PERMISSIONS.BRANDS_MANAGE,
      validate: isCatalogStatusRequest,
      handle: (context, payload) => catalogBrandsService.changeStatus(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.UNITS_LIST,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogUnitListRequest,
      handle: (context, payload) => catalogUnitsService.list(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.UNITS_GET,
      access: 'session',
      policy: CATALOG_PERMISSIONS.VIEW,
      validate: isCatalogIdRequest,
      handle: (context, payload) => catalogUnitsService.get(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.UNITS_CREATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.UNITS_MANAGE,
      validate: isCatalogUnitCreateRequest,
      handle: (context, payload) => catalogUnitsService.create(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.UNITS_UPDATE,
      access: 'session',
      policy: CATALOG_PERMISSIONS.UNITS_MANAGE,
      validate: isCatalogUnitUpdateRequest,
      handle: (context, payload) => catalogUnitsService.update(context, payload)
    }),

    defineRpcOperation({
      method: CATALOG_METHODS.UNITS_STATUS,
      access: 'session',
      policy: CATALOG_PERMISSIONS.UNITS_MANAGE,
      validate: isCatalogStatusRequest,
      handle: (context, payload) => catalogUnitsService.changeStatus(context, payload)
    }),
    defineRpcOperation({method:CATALOG_METHODS.UNITS_VISIBILITY,access:'session',policy:CATALOG_PERMISSIONS.UNITS_MANAGE,validate:isCatalogUnitVisibilityRequest,handle:(context,payload)=>catalogUnitsService.visibility(context,payload)}),
    defineRpcOperation({method:CATALOG_METHODS.UNITS_DELETE,access:'session',policy:CATALOG_PERMISSIONS.UNITS_MANAGE,validate:isCatalogUnitDeleteRequest,handle:(context,payload)=>catalogUnitsService.delete(context,payload)})
  ]
})
