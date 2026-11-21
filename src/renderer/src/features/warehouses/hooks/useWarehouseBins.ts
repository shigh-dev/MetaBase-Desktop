import { STORAGE_BIN_METHODS } from '../../../../../shared/contracts/storage-bins'
import type {
  CreateStorageBinRequest,
  UpdateStorageBinRequest,
  StorageBinIdRequest,
  StorageBinListRequest,
  StorageBinListResult,
  StorageBinRecord,
  StorageBinStatusRequest
} from '../../../../../shared/contracts/storage-bins'
import { useWarehousePage, warehouseRpc } from './useWarehouseResources'

export const warehouseBinsApi = {
  list: (request: StorageBinListRequest): Promise<StorageBinListResult> =>
    warehouseRpc(STORAGE_BIN_METHODS.LIST, request),
  get: (request: StorageBinIdRequest): Promise<StorageBinRecord | null> =>
    warehouseRpc(STORAGE_BIN_METHODS.GET, request),
  create: (request: CreateStorageBinRequest): Promise<StorageBinRecord> =>
    warehouseRpc(STORAGE_BIN_METHODS.CREATE, request),
  update: (request: UpdateStorageBinRequest): Promise<StorageBinRecord> =>
    warehouseRpc(STORAGE_BIN_METHODS.UPDATE, request),
  changeStatus: (request: StorageBinStatusRequest): Promise<StorageBinRecord> =>
    warehouseRpc(STORAGE_BIN_METHODS.STATUS, request)
} as const

function validRow(row: StorageBinRecord, query: StorageBinListRequest): boolean {
  return typeof row.tenantId === 'string' && typeof row.legalEntityId === 'string' &&
    typeof row.branchId === 'string' && row.warehouseId === query.warehouseId &&
    row.storageLocationId === query.storageLocationId &&
    typeof row.code === 'string' && typeof row.status === 'string'
}

export function useWarehouseBins(
  identityKey: string,
  query: StorageBinListRequest | null,
  revision = 0
) {
  return useWarehousePage(identityKey, query, warehouseBinsApi.list, validRow, revision)
}
