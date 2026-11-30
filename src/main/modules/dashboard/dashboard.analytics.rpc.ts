// src/main/modules/dashboard/dashboard.analytics.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { DASHBOARD_METHODS, isDashboardContextRequest } from '../../../shared/contracts/dashboard/dashboard'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'
import { readDashboardAnalytics } from './dashboard-analytics.service'

const operations: readonly RpcOperation[] = [defineRpcOperation({
  method: DASHBOARD_METHODS.ANALYTICS,
  access: 'session',
  policy: DASHBOARD_RPC_GATE_PERMISSION,
  validate: isDashboardContextRequest,
  handle: readDashboardAnalytics
})]

export default operations
