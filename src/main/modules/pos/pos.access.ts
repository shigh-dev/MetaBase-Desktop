// src\main\modules\pos\pos.access.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'

export const POS_PERMISSIONS = {
  TERMINALS_VIEW: 'pos.terminals.view',
  TERMINALS_MANAGE: 'pos.terminals.manage',
  TERMINALS_STATUS: 'pos.terminals.status',
  SESSIONS_VIEW: 'pos.sessions.view',
  SESSIONS_OPEN: 'pos.sessions.open',
  SESSIONS_MANAGE: 'pos.sessions.manage',
  CASH_VIEW: 'pos.cash.view',
  CASH_MANAGE: 'pos.cash.manage',
  CASH_CLOSE: 'pos.cash.close',
  SALES_VIEW: 'pos.sales.view',
  SALES_MANAGE: 'pos.sales.manage',
  INTEGRITY_VIEW: 'pos.integrity.view'
} as const

export type PosPermission = (typeof POS_PERMISSIONS)[keyof typeof POS_PERMISSIONS]

const definitions = [
  { code: POS_PERMISSIONS.TERMINALS_VIEW, resource: 'terminals', action: 'view', riskLevel: 'LOW' },
  { code: POS_PERMISSIONS.TERMINALS_MANAGE, resource: 'terminals', action: 'manage', riskLevel: 'HIGH' },
  { code: POS_PERMISSIONS.TERMINALS_STATUS, resource: 'terminals', action: 'status', riskLevel: 'CRITICAL' },
  { code: POS_PERMISSIONS.SESSIONS_VIEW, resource: 'sessions', action: 'view', riskLevel: 'LOW' },
  { code: POS_PERMISSIONS.SESSIONS_OPEN, resource: 'sessions', action: 'open', riskLevel: 'HIGH' },
  { code: POS_PERMISSIONS.SESSIONS_MANAGE, resource: 'sessions', action: 'manage', riskLevel: 'HIGH' },
  { code: POS_PERMISSIONS.CASH_VIEW, resource: 'cash', action: 'view', riskLevel: 'HIGH' },
  { code: POS_PERMISSIONS.CASH_MANAGE, resource: 'cash', action: 'manage', riskLevel: 'CRITICAL' },
  { code: POS_PERMISSIONS.CASH_CLOSE, resource: 'cash', action: 'close', riskLevel: 'CRITICAL' },
  { code: POS_PERMISSIONS.SALES_VIEW, resource: 'sales', action: 'view', riskLevel: 'HIGH' },
  { code: POS_PERMISSIONS.SALES_MANAGE, resource: 'sales', action: 'manage', riskLevel: 'CRITICAL' },
  { code: POS_PERMISSIONS.INTEGRITY_VIEW, resource: 'integrity', action: 'view', riskLevel: 'HIGH' }
] as const

export const POS_PERMISSION_DEFINITIONS = definitions.map((definition) => ({
  ...definition, module: 'pos' as const, allowedScope: 'BRANCH' as const,
  canUseOffline: false
}))

export const POS_RPC_GATE_PERMISSION = 'pos.rpc.access' as const
export const POS_RPC_GATE_DEFINITION = {
  code: POS_RPC_GATE_PERMISSION,
  module: 'pos', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: false
} as const

export interface PosActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}
export function authorizePos(
  context: RpcContext, permission: PosPermission,
  legalEntityId: string, branchId: string
): Promise<PosActor> {
  return authorizeFeatureOperation(context, permission, {
    scope: 'BRANCH', legalEntityId, branchId
  })
}
