import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  STORAGE_BIN_METHODS,
  isCreateStorageBinRequest,
  isStorageBinIdRequest,
  isStorageBinListRequest,
  isStorageBinStatusRequest,
  isUpdateStorageBinRequest
} from '../../../shared/contracts/storage-bins'
import { WAREHOUSE_RPC_GATE_PERMISSION } from './warehouses.rpc-policy'
import { warehouseBinsService } from './warehouses.bins.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: STORAGE_BIN_METHODS.LIST, access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION, validate: isStorageBinListRequest,
    handle: (context, request) => warehouseBinsService.list(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_BIN_METHODS.GET, access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION, validate: isStorageBinIdRequest,
    handle: (context, request) => warehouseBinsService.get(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_BIN_METHODS.CREATE, access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION, validate: isCreateStorageBinRequest,
    handle: (context, request) => warehouseBinsService.create(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_BIN_METHODS.UPDATE, access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION, validate: isUpdateStorageBinRequest,
    handle: (context, request) => warehouseBinsService.update(context, request)
  }),
  defineRpcOperation({
    method: STORAGE_BIN_METHODS.STATUS, access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION, validate: isStorageBinStatusRequest,
    handle: (context, request) => warehouseBinsService.changeStatus(context, request)
  })
]

export default operations
