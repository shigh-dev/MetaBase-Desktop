// src\main\modules\reporting\reporting.purchases.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_PURCHASES_METHODS, isReportingPurchasesRequest } from
  '../../../shared/contracts/reporting/report-purchases'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingPurchasesService } from './reporting.purchases.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_PURCHASES_METHODS.SUMMARY,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isReportingPurchasesRequest,
    handle: (context, input) => reportingPurchasesService.summary(context, input) })
]
export default operations
