// src/main/modules/warehouses/warehouses.events.ts
import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { WAREHOUSE_METHODS, isWarehouseCentralRequest, isWarehouseDeleteRequest, isWarehouseDeleteResult } from '../../../shared/contracts/warehouses'
import { STORAGE_LOCATION_METHODS } from '../../../shared/contracts/storage-locations'
import { STORAGE_BIN_METHODS } from '../../../shared/contracts/storage-bins'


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

function centralCommitted(result: unknown, payload: unknown): boolean {
  return isWarehouseCentralRequest(payload) && payload.action === 'SET' &&
    object(result) && result.id === payload.warehouseId &&
    result.warehouseVersion === payload.version &&
    result.settingsVersion === payload.settingsVersion + 1 &&
    result.configured === true && result.isCentral === true && result.eligible === true
}

const manifest: BusinessEventManifest = {
  id: 'warehouses',
  rules: [
    { method: WAREHOUSE_METHODS.CENTRAL,
      topics: ['warehouses', 'inventory', 'settings'],
      didCommit: centralCommitted },
    { method: WAREHOUSE_METHODS.CREATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: WAREHOUSE_METHODS.UPDATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: WAREHOUSE_METHODS.DELETE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result, payload) => isWarehouseDeleteRequest(payload) &&
        isWarehouseDeleteResult(result, payload) && result.status === 'DELETED' },
    { method: STORAGE_LOCATION_METHODS.CREATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: STORAGE_LOCATION_METHODS.UPDATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: STORAGE_LOCATION_METHODS.STATUS,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: STORAGE_BIN_METHODS.CREATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: STORAGE_BIN_METHODS.UPDATE,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
    { method: STORAGE_BIN_METHODS.STATUS,
      topics: ['warehouses', 'inventory'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
