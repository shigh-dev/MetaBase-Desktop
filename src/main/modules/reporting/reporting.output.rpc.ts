// src\main\modules\reporting\reporting.output.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_OUTPUT_METHODS, isReportingOutputInspectRequest } from
  '../../../shared/contracts/reporting/report-output-readiness'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingOutputService } from './reporting.output.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_OUTPUT_METHODS.INSPECT,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingOutputInspectRequest,
    handle: (context, input) => reportingOutputService.inspect(context, input) })
]
export default operations
