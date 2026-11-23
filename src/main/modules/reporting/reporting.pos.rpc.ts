// src\main\modules\reporting\reporting.pos.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_POS_METHODS, isReportingPosRequest } from '../../../shared/contracts/reporting/report-pos'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingPosService } from './reporting.pos.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_POS_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingPosRequest,
    handle: (context, input) => reportingPosService.summary(context, input) })
]
export default operations
