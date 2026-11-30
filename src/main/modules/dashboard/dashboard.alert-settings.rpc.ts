// src/main/modules/dashboard/dashboard.alert-settings.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { DASHBOARD_METHODS, isDashboardAlertSettingsRequest } from '../../../shared/contracts/dashboard/dashboard'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'
import { updateDashboardAlertConfiguration } from './dashboard-alert-settings.service'

const operations: readonly RpcOperation[] = [defineRpcOperation({
  method: DASHBOARD_METHODS.UPDATE_ALERT_SETTINGS,
  access: 'session',
  policy: DASHBOARD_RPC_GATE_PERMISSION,
  validate: isDashboardAlertSettingsRequest,
  handle: updateDashboardAlertConfiguration
})]

export default operations
