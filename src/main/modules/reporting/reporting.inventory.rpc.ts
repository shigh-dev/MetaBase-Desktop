// src\main\modules\reporting\reporting.inventory.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_INVENTORY_METHODS, isReportingInventoryRequest } from '../../../shared/contracts/reporting/report-inventory'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingInventoryService } from './reporting.inventory.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_INVENTORY_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingInventoryRequest,
    handle: (context, input) => reportingInventoryService.summary(context, input) })
]
export default operations
