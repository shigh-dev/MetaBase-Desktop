import { defineRpcOperation, type RpcOperation } from '../../platform/ipc/rpc-router'
import { DASHBOARD_LABOR_METHOD,isDashboardLaborRequest } from '../../../shared/contracts/dashboard/dashboard-labor'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'
import { readDashboardLabor } from './dashboard-labor.service'
const operations:readonly RpcOperation[]=[defineRpcOperation({
  method:DASHBOARD_LABOR_METHOD,access:'session',policy:DASHBOARD_RPC_GATE_PERMISSION,
  validate:isDashboardLaborRequest,handle:readDashboardLabor
})]
export default operations
