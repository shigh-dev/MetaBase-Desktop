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
    { method: CATALOG_METHODS.CATEGORIES_UPDATE,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
    { method: CATALOG_METHODS.CATEGORIES_STATUS,
      topics: ['catalog', 'products'],
      didCommit: (result) => record(result) },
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
    { method: CATALOG_METHODS.UNITS_STATUS,
      topics: ['catalog', 'products', 'inventory'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
