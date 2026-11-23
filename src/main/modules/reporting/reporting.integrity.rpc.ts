// src\main\modules\reporting\reporting.integrity.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_INTEGRITY_METHODS, isReportingIntegrityRequest } from '../../../shared/contracts/reporting/report-integrity'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingIntegrityService } from './reporting.integrity.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_INTEGRITY_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingIntegrityRequest,
    handle: (context, input) => reportingIntegrityService.summary(context, input) })
]
export default operations
