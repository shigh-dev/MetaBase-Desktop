// src/main/modules/purchase-returns/purchase-returns.permission-definitions.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'

export const PURCHASE_RETURN_PERMISSIONS = {
  VIEW: 'purchase-returns.returns.view',
  MANAGE: 'purchase-returns.returns.manage',
  APPROVE: 'purchase-returns.returns.approve',
  POST: 'purchase-returns.returns.post',
  LOCAL: 'purchase-returns.returns.local',
  INTEGRITY_VIEW: 'purchase-returns.integrity.view'
} as const

export type PurchaseReturnPermissionCode =
  (typeof PURCHASE_RETURN_PERMISSIONS)[keyof typeof PURCHASE_RETURN_PERMISSIONS]

// Online approval/posting still require online access and verified workflow evidence.
// The generic requiresOnlineApproval gate is not implemented by the local authorizer.
export const PURCHASE_RETURN_PERMISSION_DEFINITIONS = [
  { code: PURCHASE_RETURN_PERMISSIONS.VIEW, module: 'purchase-returns', resource: 'returns', action: 'view', riskLevel: 'LOW', allowedScope: 'BRANCH', canUseOffline: true },
  { code: PURCHASE_RETURN_PERMISSIONS.MANAGE, module: 'purchase-returns', resource: 'returns', action: 'manage', riskLevel: 'HIGH', allowedScope: 'BRANCH', canUseOffline: true },
  { code: PURCHASE_RETURN_PERMISSIONS.APPROVE, module: 'purchase-returns', resource: 'returns', action: 'approve', riskLevel: 'CRITICAL', allowedScope: 'BRANCH', canUseOffline: false },
  { code: PURCHASE_RETURN_PERMISSIONS.POST, module: 'purchase-returns', resource: 'returns', action: 'post', riskLevel: 'CRITICAL', allowedScope: 'BRANCH', canUseOffline: false },
  { code: PURCHASE_RETURN_PERMISSIONS.LOCAL, module: 'purchase-returns', resource: 'returns', action: 'local', riskLevel: 'CRITICAL', allowedScope: 'BRANCH', canUseOffline: true },
  { code: PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW, module: 'purchase-returns', resource: 'integrity', action: 'view', riskLevel: 'HIGH', allowedScope: 'BRANCH', canUseOffline: true }
] as const

export interface PurchaseReturnActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizePurchaseReturnOperation(
  context: RpcContext, permission: PurchaseReturnPermissionCode,
  legalEntityId: string, branchId: string
): Promise<PurchaseReturnActor> {
  const { authorizeFeatureOperation } = await import('../../platform/authorization/feature.authorization')
  return authorizeFeatureOperation(context, permission, {
    scope: 'BRANCH', legalEntityId, branchId
  })
}
