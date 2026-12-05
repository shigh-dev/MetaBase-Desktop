// src/renderer/src/features/warehouses/hooks/useWarehouseCore.ts
import { WAREHOUSE_METHODS, WAREHOUSE_STATUSES, WAREHOUSE_TYPES, isWarehouseDeleteRequest, isWarehouseDeleteResult } from '../../../../../shared/contracts/warehouses'

import { isWarehouseUuid, isWarehouseVersion } from '../../../../../shared/contracts/warehouse-validation'

import type {
  WarehouseDeleteRequest,
  WarehouseDeleteResult,
  CreateWarehouseRequest,
  UpdateWarehouseRequest,
  WarehouseIdRequest,
  WarehouseListRequest,
  WarehouseListResult,
  WarehouseRecord,
  WarehouseStatusRequest,
  WarehouseRegistrationScope,
  WarehouseRegistrationPreview,
  WarehouseCentralRequest,
  WarehouseCentralState
} from '../../../../../shared/contracts/warehouses'

import { useWarehousePage, warehouseRpc } from './useWarehouseResources'

async function deleteWarehouse(request: WarehouseDeleteRequest): Promise<WarehouseDeleteResult> {
  if (!isWarehouseDeleteRequest(request)) throw new Error('INVALID_PAYLOAD')
  const result = await warehouseRpc<unknown>(WAREHOUSE_METHODS.DELETE, request)
  if (!isWarehouseDeleteResult(result, request)) throw new Error('INTERNAL_ERROR')
  return result
}

export const warehousesApi = {
  central: (request: WarehouseCentralRequest): Promise<WarehouseCentralState> =>
    warehouseRpc(WAREHOUSE_METHODS.CENTRAL, request),

  preview: (request: WarehouseRegistrationScope): Promise<WarehouseRegistrationPreview> =>
    warehouseRpc(WAREHOUSE_METHODS.PREVIEW, request),

  list: (request: WarehouseListRequest): Promise<WarehouseListResult> =>
    warehouseRpc(WAREHOUSE_METHODS.LIST, request),

  get: (request: WarehouseIdRequest): Promise<WarehouseRecord | null> =>
    warehouseRpc(WAREHOUSE_METHODS.GET, request),

  create: (request: CreateWarehouseRequest): Promise<WarehouseRecord> =>
    warehouseRpc(WAREHOUSE_METHODS.CREATE, request),

  update: (request: UpdateWarehouseRequest): Promise<WarehouseRecord> =>
    warehouseRpc(WAREHOUSE_METHODS.UPDATE, request),

  delete: deleteWarehouse,

  changeStatus: async (request: WarehouseStatusRequest): Promise<WarehouseRecord> => {
    if (request.status !== 'ARCHIVED') throw new Error('INVALID_REQUEST')
    const result = await deleteWarehouse({ warehouseId: request.warehouseId, version: request.version })
    if (result.status !== 'DELETED') throw new Error('CONFLICT')
    return result.record
  }
} as const

function validRow(row: WarehouseRecord, query: WarehouseListRequest): boolean {
  return (
    isWarehouseUuid(row.id) &&
    isWarehouseUuid(row.tenantId) &&
    isWarehouseUuid(row.legalEntityId) &&
    isWarehouseUuid(row.branchId) &&
    isWarehouseVersion(row.version) &&
    typeof row.code === 'string' && row.code.length > 0 &&
    typeof row.name === 'string' && row.name.length > 0 &&
    WAREHOUSE_STATUSES.includes(row.status) &&
    WAREHOUSE_TYPES.includes(row.type) &&
    row.status !== 'ARCHIVED' && row.archivedAt === null &&
    typeof row.isDefault === 'boolean' &&
    typeof row.isSystemProtected === 'boolean' &&
    (!query.status || query.status === 'ALL' || row.status === query.status) &&
    (!query.type || query.type === 'ALL' || row.type === query.type) &&
    (!query.legalEntityId || row.legalEntityId === query.legalEntityId) &&
    (!query.branchId || row.branchId === query.branchId)
  )
}

export function useWarehouses(
  identityKey: string,
  query: WarehouseListRequest | null,
  revision = 0
) {
  return useWarehousePage(identityKey, query, warehousesApi.list, validRow, revision)
}
