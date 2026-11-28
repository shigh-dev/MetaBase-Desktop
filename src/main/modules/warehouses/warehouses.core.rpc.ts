// src/main/modules/warehouses/warehouses.core.rpc.ts
import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'

import type {
  RpcOperation
} from '../../platform/ipc/rpc-router'

import {
  WAREHOUSE_METHODS,
  isWarehouseListRequest,
  isWarehouseRegistrationScope,
  isWarehouseCentralRequest,
  isWarehouseIdRequest,
  isCreateWarehouseRequest,
  isUpdateWarehouseRequest,
  isWarehouseStatusRequest
} from '../../../shared/contracts/warehouses'

import {
  WAREHOUSE_RPC_GATE_PERMISSION
} from './warehouses.rpc-policy'

import {
  warehousesService
} from './warehouses.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: WAREHOUSE_METHODS.CENTRAL,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseCentralRequest,

    handle: (context, request) =>
      warehousesService.central(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.PREVIEW,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseRegistrationScope,

    handle: (context, request) =>
      warehousesService.preview(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.LIST,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseListRequest,

    handle: (context, request) =>
      warehousesService.list(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.GET,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseIdRequest,

    handle: (context, request) =>
      warehousesService.get(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.CREATE,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isCreateWarehouseRequest,

    handle: (context, request) =>
      warehousesService.create(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.UPDATE,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isUpdateWarehouseRequest,

    handle: (context, request) =>
      warehousesService.update(
        context,
        request
      )
  }),

  defineRpcOperation({
    method: WAREHOUSE_METHODS.STATUS,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseStatusRequest,

    handle: (context, request) =>
      warehousesService.changeStatus(
        context,
        request
      )
  })
]

export default operations