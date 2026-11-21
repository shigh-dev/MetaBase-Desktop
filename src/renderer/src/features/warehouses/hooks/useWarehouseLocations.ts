import { STORAGE_LOCATION_METHODS } from '../../../../../shared/contracts/storage-locations'
import type {
  CreateStorageLocationRequest,
  UpdateStorageLocationRequest,
  StorageLocationIdRequest,
  StorageLocationListRequest,
  StorageLocationListResult,
  StorageLocationRecord,
  StorageLocationStatusRequest
} from '../../../../../shared/contracts/storage-locations'
import { useWarehousePage, warehouseRpc } from './useWarehouseResources'

export const warehouseLocationsApi = {
  list: (request: StorageLocationListRequest): Promise<StorageLocationListResult> =>
    warehouseRpc(STORAGE_LOCATION_METHODS.LIST, request),
  get: (request: StorageLocationIdRequest): Promise<StorageLocationRecord | null> =>
    warehouseRpc(STORAGE_LOCATION_METHODS.GET, request),
  create: (request: CreateStorageLocationRequest): Promise<StorageLocationRecord> =>
    warehouseRpc(STORAGE_LOCATION_METHODS.CREATE, request),
  update: (request: UpdateStorageLocationRequest): Promise<StorageLocationRecord> =>
    warehouseRpc(STORAGE_LOCATION_METHODS.UPDATE, request),
  changeStatus: (request: StorageLocationStatusRequest): Promise<StorageLocationRecord> =>
    warehouseRpc(STORAGE_LOCATION_METHODS.STATUS, request)
} as const

function validRow(row: StorageLocationRecord, query: StorageLocationListRequest): boolean {
  return typeof row.id === 'string' && typeof row.tenantId === 'string' &&
    typeof row.legalEntityId === 'string' && typeof row.branchId === 'string' &&
    row.warehouseId === query.warehouseId &&
    typeof row.code === 'string' && typeof row.name === 'string' &&
    typeof row.hasBins === 'boolean' && typeof row.status === 'string'
}

export function useWarehouseLocations(
  identityKey: string,
  query: StorageLocationListRequest | null,
  revision = 0
) {
  return useWarehousePage(identityKey, query, warehouseLocationsApi.list, validRow, revision)
}
