import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  WAREHOUSE_INTEGRITY_METHODS,
  isWarehouseIntegrityRequest
} from '../../../shared/contracts/warehouse-integrity'
import { WAREHOUSE_RPC_GATE_PERMISSION } from './warehouses.rpc-policy'
import { warehouseIntegrityService } from './warehouses.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: WAREHOUSE_INTEGRITY_METHODS.CHECK,
    access: 'session',
    policy: WAREHOUSE_RPC_GATE_PERMISSION,
    validate: isWarehouseIntegrityRequest,
    handle: (context, request) => warehouseIntegrityService.check(context, request)
  })
]

export default operations
