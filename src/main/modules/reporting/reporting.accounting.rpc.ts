// src\main\modules\reporting\reporting.accounting.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_ACCOUNTING_METHODS, isReportingAccountingRequest } from '../../../shared/contracts/reporting/report-accounting'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingAccountingService } from './reporting.accounting.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_ACCOUNTING_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingAccountingRequest,
    handle: (context, input) => reportingAccountingService.summary(context, input) })
]
export default operations
