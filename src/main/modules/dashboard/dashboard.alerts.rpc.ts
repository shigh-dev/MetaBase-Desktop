// src/main/modules/dashboard/dashboard.alerts.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { DASHBOARD_METHODS, isDashboardContextRequest } from '../../../shared/contracts/dashboard/dashboard'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'
import { readDashboardAlerts } from './dashboard-alerts.service'

const operations: readonly RpcOperation[] = [defineRpcOperation({
  method: DASHBOARD_METHODS.ALERTS,
  access: 'session',
  policy: DASHBOARD_RPC_GATE_PERMISSION,
  validate: isDashboardContextRequest,
  handle: readDashboardAlerts
})]

export default operations
