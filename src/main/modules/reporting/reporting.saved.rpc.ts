// src\main\modules\reporting\reporting.saved.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { REPORTING_SAVED_METHODS, isSavedReportDraftListRequest,
  isSavedReportDraftGetRequest, isSavedReportDraftCreateRequest } from
  '../../../shared/contracts/reporting/saved-reports'
import { REPORTING_RPC_GATE_PERMISSION } from './reporting.access'
import { reportingSavedService } from './reporting.saved.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: REPORTING_SAVED_METHODS.LIST_DRAFTS,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isSavedReportDraftListRequest,
    handle: (context, input) => reportingSavedService.listDrafts(context, input) }),
  defineRpcOperation({ method: REPORTING_SAVED_METHODS.GET_DRAFT,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isSavedReportDraftGetRequest,
    handle: (context, input) => reportingSavedService.getDraft(context, input) }),
  defineRpcOperation({ method: REPORTING_SAVED_METHODS.CREATE_DRAFT,
    access: 'session', policy: REPORTING_RPC_GATE_PERMISSION,
    validate: isSavedReportDraftCreateRequest,
    handle: (context, input) => reportingSavedService.createDraft(context, input) })
]
export default operations
