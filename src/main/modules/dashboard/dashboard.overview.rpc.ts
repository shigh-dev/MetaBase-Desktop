// src/main/modules/dashboard/dashboard.overview.rpc.ts

import { connectDatabase } from '../../database/client'
import { defineRpcOperation, RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { DASHBOARD_METHODS, isDashboardContextRequest } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardContextResult, DashboardSnapshot } from '../../../shared/contracts/dashboard/dashboard'
import { DASHBOARD_RPC_GATE_PERMISSION } from './dashboard.permissions'
import { DashboardPeriodError, resolveDashboardPeriod } from './dashboard-period'
import {
  authorizeDashboardBranch,
  requireDashboardActiveBranch,
  requireDashboardCurrentSession
} from './dashboard.scope'

import { readDashboardSnapshot } from './dashboard.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: DASHBOARD_METHODS.SNAPSHOT,
    access: 'session',
    policy: DASHBOARD_RPC_GATE_PERMISSION,
    validate: isDashboardContextRequest,
    handle: (context, input): Promise<DashboardSnapshot> => readDashboardSnapshot(context, input)
  }),
  defineRpcOperation({
    method: DASHBOARD_METHODS.CONTEXT,
    access: 'session',
    policy: DASHBOARD_RPC_GATE_PERMISSION,
    validate: isDashboardContextRequest,
    handle: async (context, input): Promise<DashboardContextResult> => {
      const actor = await authorizeDashboardBranch(context, input)
      const db = await connectDatabase()
      const branch = await db.$transaction(tx => requireDashboardActiveBranch(tx, actor, input))
      const now = new Date()
      try {
        const period = resolveDashboardPeriod(input.period, branch.timeZone, now)
        await requireDashboardCurrentSession(context, actor)
        return {
          legalEntityId: input.legalEntityId,
          branchId: input.branchId,
          period,
          asOfUtc: now.toISOString()
        }
      } catch (error) {
        if (error instanceof DashboardPeriodError) {
          throw new RpcFault(error.reason === 'INVALID_PERIOD' ? 'INVALID_PAYLOAD' : 'UNAVAILABLE')
        }
        throw error
      }
    }
  })
]

export default operations
