// src/renderer/src/features/warehouses/hooks/useWarehouseCore.ts
import { WAREHOUSE_METHODS } from '../../../../../shared/contracts/warehouses'

import type {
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

  changeStatus: (request: WarehouseStatusRequest): Promise<WarehouseRecord> =>
    warehouseRpc(WAREHOUSE_METHODS.STATUS, request)
} as const

function validRow(row: WarehouseRecord, query: WarehouseListRequest): boolean {
  return (
    typeof row.tenantId === 'string' &&
    !!row.tenantId &&
    typeof row.legalEntityId === 'string' &&
    !!row.legalEntityId &&
    typeof row.branchId === 'string' &&
    !!row.branchId &&
    typeof row.code === 'string' &&
    typeof row.name === 'string' &&
    typeof row.status === 'string' &&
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
