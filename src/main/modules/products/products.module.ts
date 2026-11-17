// src/main/modules/products/products.module.ts

import {
  PRODUCT_METHODS,
  isProductListRequest,
  isProductIdRequest,
  isCreateProductRequest,
  isUpdateProductRequest,
  isChangeProductStatusRequest
} from '../../../shared/contracts/products'

import {
  isProductChildListRequest,
  isCreateProductVariantRequest,
  isUpdateProductVariantRequest,
  isChangeProductVariantStatusRequest,
  isCreateProductBarcodeRequest,
  isUpdateProductBarcodeRequest,
  isChangeProductBarcodeStatusRequest
} from '../../../shared/contracts/product-variants'

import {
  isProductDetailListRequest,
  isProductAttributeListRequest,
  isCreateProductAttributeRequest,
  isUpdateProductAttributeRequest,
  isChangeProductAttributeStatusRequest,
  isSaveProductAttributeValueRequest,
  isArchiveProductAttributeValueRequest,
  isCreateProductUnitRequest,
  isUpdateProductUnitRequest,
  isChangeProductUnitStatusRequest,
  isCreateProductConversionRequest,
  isUpdateProductConversionRequest,
  isChangeProductConversionStatusRequest,
  isProductMediaImportRequest,
  isProductMediaUpdateRequest,
  isProductMediaArchiveRequest,
  isProductMediaReadRequest
} from '../../../shared/contracts/product-details'

import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'

import {
  defineBackendModule
} from '../../platform/modules/registry'

import {
  PRODUCT_PERMISSIONS
} from './products.permissions'

import {
  productsService
} from './products.service'

import {
  productsLifecycleService
} from './products.lifecycle.service'

import {
  productsVariantsService
} from './products.variants.service'

import {
  productsBarcodesService
} from './products.barcodes.service'

import {
  productsAttributesService
} from './products.attributes.service'

import {
  productsAttributeValuesService
} from './products.attribute-values.service'

import {
  productsUnitsService
} from './products.units.service'

import {
  productsConversionsService
} from './products.conversions.service'

import {
  productsMediaService
} from './products.media.service'

export default defineBackendModule({
  id: 'products',

  operations: [
    // --------------------------------------------------
    // Products
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductListRequest,
      handle: (context, payload) =>
        productsService.list(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.GET,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductIdRequest,
      handle: (context, payload) =>
        productsService.get(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MANAGE,
      validate: isCreateProductRequest,
      handle: (context, payload) =>
        productsService.create(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MANAGE,
      validate: isUpdateProductRequest,
      handle: (context, payload) =>
        productsService.update(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.CHANGE_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MANAGE,
      validate: isChangeProductStatusRequest,
      handle: (context, payload) =>
        productsLifecycleService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Variants
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.VARIANTS_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductChildListRequest,
      handle: (context, payload) =>
        productsVariantsService.list(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.VARIANTS_CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VARIANTS_MANAGE,
      validate: isCreateProductVariantRequest,
      handle: (context, payload) =>
        productsVariantsService.create(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.VARIANTS_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VARIANTS_MANAGE,
      validate: isUpdateProductVariantRequest,
      handle: (context, payload) =>
        productsVariantsService.update(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.VARIANTS_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VARIANTS_MANAGE,
      validate: isChangeProductVariantStatusRequest,
      handle: (context, payload) =>
        productsVariantsService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Barcodes
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.BARCODES_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductChildListRequest,
      handle: (context, payload) =>
        productsBarcodesService.list(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.BARCODES_CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.BARCODES_MANAGE,
      validate: isCreateProductBarcodeRequest,
      handle: (context, payload) =>
        productsBarcodesService.create(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.BARCODES_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.BARCODES_MANAGE,
      validate: isUpdateProductBarcodeRequest,
      handle: (context, payload) =>
        productsBarcodesService.update(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.BARCODES_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.BARCODES_MANAGE,
      validate: isChangeProductBarcodeStatusRequest,
      handle: (context, payload) =>
        productsBarcodesService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Attribute Definitions
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTES_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductAttributeListRequest,
      handle: (context, payload) =>
        productsAttributesService.list(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTES_CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
      validate: isCreateProductAttributeRequest,
      handle: (context, payload) =>
        productsAttributesService.create(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTES_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
      validate: isUpdateProductAttributeRequest,
      handle: (context, payload) =>
        productsAttributesService.update(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTES_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
      validate: isChangeProductAttributeStatusRequest,
      handle: (context, payload) =>
        productsAttributesService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Attribute Values
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTE_VALUES_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductDetailListRequest,
      handle: (context, payload) =>
        productsAttributeValuesService.list(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTE_VALUES_SAVE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
      validate: isSaveProductAttributeValueRequest,
      handle: (context, payload) =>
        productsAttributeValuesService.save(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.ATTRIBUTE_VALUES_ARCHIVE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
      validate: isArchiveProductAttributeValueRequest,
      handle: (context, payload) =>
        productsAttributeValuesService.archive(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Units
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.UNITS_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductDetailListRequest,
      handle: (context, payload) =>
        productsUnitsService.list(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.UNITS_CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isCreateProductUnitRequest,
      handle: (context, payload) =>
        productsUnitsService.create(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.UNITS_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isUpdateProductUnitRequest,
      handle: (context, payload) =>
        productsUnitsService.update(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.UNITS_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isChangeProductUnitStatusRequest,
      handle: (context, payload) =>
        productsUnitsService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Unit Conversions
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.CONVERSIONS_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductDetailListRequest,
      handle: (context, payload) =>
        productsConversionsService.list(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.CONVERSIONS_CREATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isCreateProductConversionRequest,
      handle: (context, payload) =>
        productsConversionsService.create(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.CONVERSIONS_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isUpdateProductConversionRequest,
      handle: (context, payload) =>
        productsConversionsService.update(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.CONVERSIONS_STATUS,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.UNITS_MANAGE,
      validate: isChangeProductConversionStatusRequest,
      handle: (context, payload) =>
        productsConversionsService.changeStatus(
          context,
          payload
        )
    }),

    // --------------------------------------------------
    // Product Media
    // --------------------------------------------------

    defineRpcOperation({
      method: PRODUCT_METHODS.MEDIA_LIST,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductDetailListRequest,
      handle: (context, payload) =>
        productsMediaService.list(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.MEDIA_IMPORT,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MEDIA_MANAGE,
      validate: isProductMediaImportRequest,
      handle: (context, payload) =>
        productsMediaService.import(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.MEDIA_UPDATE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MEDIA_MANAGE,
      validate: isProductMediaUpdateRequest,
      handle: (context, payload) =>
        productsMediaService.update(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.MEDIA_ARCHIVE,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.MEDIA_MANAGE,
      validate: isProductMediaArchiveRequest,
      handle: (context, payload) =>
        productsMediaService.archive(context, payload)
    }),

    defineRpcOperation({
      method: PRODUCT_METHODS.MEDIA_READ,
      access: 'session',
      policy: PRODUCT_PERMISSIONS.VIEW,
      validate: isProductMediaReadRequest,
      handle: (context, payload) =>
        productsMediaService.read(context, payload)
    })
  ]
})