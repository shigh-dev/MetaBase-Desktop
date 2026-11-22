// src\main\modules\sales-returns\sales-returns.access.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeSalesOperation, SALES_PERMISSIONS } from '../sales/sales.permission-definitions'

export const SALES_RETURNS_PERMISSIONS = {
  VIEW: 'sales-returns.drafts.view',
  MANAGE: 'sales-returns.drafts.manage',
  APPROVE: 'sales-returns.approval.manage',
  STOCK: 'sales-returns.stock.post',
  REFUND: 'sales-returns.refunds.view'
} as const
export const SALES_RETURNS_RPC_GATE = 'sales-returns.rpc.access' as const
export const SALES_RETURNS_DEFINITIONS = [
  { code: SALES_RETURNS_PERMISSIONS.VIEW, resource: 'drafts', action: 'view', riskLevel: 'HIGH' as const },
  { code: SALES_RETURNS_PERMISSIONS.MANAGE, resource: 'drafts', action: 'manage', riskLevel: 'HIGH' as const },
  { code: SALES_RETURNS_PERMISSIONS.APPROVE, resource: 'approval', action: 'manage', riskLevel: 'CRITICAL' as const },
  { code: SALES_RETURNS_PERMISSIONS.STOCK, resource: 'stock', action: 'post', riskLevel: 'CRITICAL' as const },
  { code: SALES_RETURNS_PERMISSIONS.REFUND, resource: 'refunds', action: 'view', riskLevel: 'HIGH' as const }
].map(item => ({ ...item, module: 'sales-returns' as const,
  allowedScope: 'BRANCH' as const, canUseOffline: false }))
export const SALES_RETURNS_GATE_DEFINITION = {
  code: SALES_RETURNS_RPC_GATE, module: 'sales-returns', resource: 'rpc',
  action: 'access', riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: false
} as const
export async function authorizeSalesReturn(context: RpcContext,
  scope: { legalEntityId: string; branchId: string }, write: boolean
): Promise<AuthorizedFeatureActor> {
  const actor = await authorizeFeatureOperation(context,
    write ? SALES_RETURNS_PERMISSIONS.MANAGE : SALES_RETURNS_PERMISSIONS.VIEW,
    { scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId })
  await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
    scope.legalEntityId, scope.branchId)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
  return actor
}
