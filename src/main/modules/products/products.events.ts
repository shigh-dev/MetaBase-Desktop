// src/main/modules/products/products.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { PRODUCT_METHODS } from '../../../shared/contracts/products'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, idKey = 'id', status?: string): boolean {
  return object(value) && typeof value[idKey] === 'string' &&
    (value[idKey] as string).length > 0 && typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) && value.version > 0 &&
    typeof value.status === 'string' && value.status.length > 0 &&
    (status === undefined || value.status === status)
}

const manifest: BusinessEventManifest = {
  id: 'products',
  rules: [
    { method: PRODUCT_METHODS.CREATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.UPDATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.CHANGE_STATUS,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.DELETE,
      topics: ['products', 'inventory'],
      didCommit: (result) => object(result) && result.deleted === true && typeof result.productId === 'string' && result.productId.length > 0 },
    { method: PRODUCT_METHODS.VARIANTS_CREATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.VARIANTS_UPDATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.VARIANTS_STATUS,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.BARCODES_CREATE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.BARCODES_UPDATE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.BARCODES_STATUS,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.ATTRIBUTES_CREATE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.ATTRIBUTES_UPDATE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.ATTRIBUTES_STATUS,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.UNITS_CREATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.UNITS_UPDATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.UNITS_STATUS,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.CONVERSIONS_CREATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.CONVERSIONS_UPDATE,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.CONVERSIONS_STATUS,
      topics: ['products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.ATTRIBUTE_VALUES_SAVE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.ATTRIBUTE_VALUES_ARCHIVE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.MEDIA_IMPORT,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.MEDIA_UPDATE,
      topics: ['products'],
      didCommit: (result) => record(result) },
    { method: PRODUCT_METHODS.MEDIA_ARCHIVE,
      topics: ['products'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
