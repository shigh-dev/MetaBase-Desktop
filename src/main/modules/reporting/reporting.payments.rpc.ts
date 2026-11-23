// src\main\modules\reporting\reporting.payments.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_PAYMENTS_METHODS, isReportingPaymentsRequest } from '../../../shared/contracts/reporting/report-payments'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingPaymentsService } from './reporting.payments.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_PAYMENTS_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingPaymentsRequest,
    handle: (context, input) => reportingPaymentsService.summary(context, input) })
]
export default operations
