// src/main/modules/catalog/catalog.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { CATALOG_METHODS } from '../../../shared/contracts/catalog'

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
  id: 'catalog',
  rules: [
    { method: CATALOG_METHODS.CATEGORIES_CREATE,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.CATEGORIES_STATUS,
      topics: ['catalog', 'products'],
      didCommit: (result, payload) => object(result) && object(payload) &&
        (payload.status === 'ACTIVE' || payload.status === 'INACTIVE') &&
        record(result, 'id', payload.status) && result.id === payload.id &&
        typeof payload.version === 'number' && Number.isSafeInteger(payload.version) &&
        result.version === payload.version + 1 },
    { method: CATALOG_METHODS.CATEGORIES_UPDATE,
      topics: ['catalog', 'products'],
      didCommit: (result, payload) => object(result) && object(payload) && record(result) &&
        result.id === payload.id && typeof payload.version === 'number' &&
        Number.isSafeInteger(payload.version) && result.version === payload.version + 1 },
    { method: CATALOG_METHODS.CATEGORIES_DELETE,
      topics: ['catalog', 'products', 'inventory', 'pricing'],
      didCommit: (result, payload) => object(result) && object(payload) && result.deleted === true &&
        typeof result.id === 'string' && result.id === payload.id &&
        typeof result.version === 'number' && Number.isSafeInteger(result.version) &&
        result.version === payload.version && payload.confirm === true &&
        typeof result.deletedProductCount === 'number' && Number.isSafeInteger(result.deletedProductCount) &&
        result.deletedProductCount >= 0 && result.deletedProductCount === payload.productCount },
    { method: CATALOG_METHODS.BRANDS_CREATE,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.BRANDS_UPDATE,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.BRANDS_STATUS,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.UNITS_CREATE,
      topics: ['catalog', 'products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.UNITS_UPDATE,
      topics: ['catalog', 'products', 'inventory'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.UNITS_VISIBILITY, topics: ['catalog','products'], didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.UNITS_DELETE, topics: ['catalog','products','inventory','pricing'], didCommit: (result) => object(result) && result.deleted === true && typeof result.id === 'string' },
    { method: CATALOG_METHODS.UNITS_STATUS,
      topics: ['catalog', 'products', 'inventory'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
