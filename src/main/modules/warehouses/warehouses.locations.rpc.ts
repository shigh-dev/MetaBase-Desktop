import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  STORAGE_LOCATION_METHODS,
  isCreateStorageLocationRequest,
  isStorageLocationIdRequest,
  isStorageLocationListRequest,
  isStorageLocationStatusRequest,
  isUpdateStorageLocationRequest
} from '../../../shared/contracts/storage-locations'
import { WAREHOUSE_RPC_GATE_PERMISSION } from './warehouses.rpc-policy'
import { warehouseLocationsService } from './warehouses.locations.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: STORAGE_LOCATION_METHODS.LIST,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isStorageLocationListRequest,
    handle: (context, request) => warehouseLocationsService.list(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_LOCATION_METHODS.GET,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isStorageLocationIdRequest,
    handle: (context, request) => warehouseLocationsService.get(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_LOCATION_METHODS.CREATE,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isCreateStorageLocationRequest,
    handle: (context, request) => warehouseLocationsService.create(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_LOCATION_METHODS.UPDATE,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isUpdateStorageLocationRequest,
    handle: (context, request) => warehouseLocationsService.update(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_LOCATION_METHODS.STATUS,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isStorageLocationStatusRequest,
    handle: (context, request) => warehouseLocationsService.changeStatus(context, request)
  })
]

export default operations
