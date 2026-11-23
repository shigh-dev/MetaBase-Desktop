// src\main\modules\reporting\reporting.sales.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_SALES_METHODS, isReportingSalesRequest } from
  '../../../shared/contracts/reporting/report-sales'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingSalesService } from './reporting.sales.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_SALES_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingSalesRequest,
    handle: (context, input) => reportingSalesService.summary(context, input) })
]
export default operations
