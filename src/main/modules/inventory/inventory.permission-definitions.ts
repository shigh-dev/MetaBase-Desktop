// src/main/modules/inventory/inventory.permission-definitions.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'

export const INVENTORY_PERMISSIONS = {
  VIEW: 'inventory.view',
  MOVEMENTS_VIEW: 'inventory.movements.view',
  MOVEMENTS_POST: 'inventory.movements.post',
  BALANCES_VIEW: 'inventory.balances.view',
  TRACKING_VIEW: 'inventory.tracking.view',
  TRACKING_MANAGE: 'inventory.tracking.manage',
  RESERVATIONS_VIEW: 'inventory.reservations.view',
  RESERVATIONS_MANAGE: 'inventory.reservations.manage',
  ADJUSTMENTS_VIEW: 'inventory.adjustments.view',
  ADJUSTMENTS_MANAGE: 'inventory.adjustments.manage',
  COUNTS_VIEW: 'inventory.counts.view',
  COUNTS_MANAGE: 'inventory.counts.manage',
  TRANSFERS_VIEW: 'inventory.transfers.view',
  TRANSFERS_MANAGE: 'inventory.transfers.manage',
  TRANSFERS_LOCAL: 'inventory.transfers.local',
  APPROVAL_APPLY: 'inventory.approvals.apply',
  INTEGRITY_VIEW: 'inventory.integrity.view'
} as const

export type InventoryPermissionCode =
  (typeof INVENTORY_PERMISSIONS)[keyof typeof INVENTORY_PERMISSIONS]

const permissions = [
  { code: INVENTORY_PERMISSIONS.VIEW, resource: 'inventory', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.MOVEMENTS_VIEW, resource: 'stock-movements', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.MOVEMENTS_POST, resource: 'stock-movements', action: 'post', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.BALANCES_VIEW, resource: 'stock-balances', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.TRACKING_VIEW, resource: 'stock-tracking', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.TRACKING_MANAGE, resource: 'stock-tracking', action: 'manage', riskLevel: 'HIGH', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.RESERVATIONS_VIEW, resource: 'stock-reservations', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.RESERVATIONS_MANAGE, resource: 'stock-reservations', action: 'manage', riskLevel: 'HIGH', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.ADJUSTMENTS_VIEW, resource: 'stock-adjustments', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.ADJUSTMENTS_MANAGE, resource: 'stock-adjustments', action: 'manage', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.COUNTS_VIEW, resource: 'stock-counts', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.COUNTS_MANAGE, resource: 'stock-counts', action: 'manage', riskLevel: 'HIGH', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.TRANSFERS_VIEW, resource: 'stock-transfers', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.TRANSFERS_LOCAL, resource: 'stock-transfers', action: 'local', riskLevel: 'CRITICAL', canUseOffline: true },
  { code: INVENTORY_PERMISSIONS.TRANSFERS_MANAGE, resource: 'stock-transfers', action: 'manage', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.APPROVAL_APPLY, resource: 'inventory-approvals', action: 'apply', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: INVENTORY_PERMISSIONS.INTEGRITY_VIEW, resource: 'inventory-integrity', action: 'view', riskLevel: 'HIGH', canUseOffline: false }
] as const

export const INVENTORY_PERMISSION_DEFINITIONS = permissions.map((definition) => ({
  ...definition,
  module: 'inventory' as const,
  allowedScope: 'BRANCH' as const
}))

export interface AuthorizedInventoryActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizeInventoryOperation(
  context: RpcContext,
  permissionCode: InventoryPermissionCode,
  legalEntityId: string,
  branchId: string
): Promise<AuthorizedInventoryActor> {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )
  return authorizeFeatureOperation(context, permissionCode, {
    scope: 'BRANCH',
    legalEntityId,
    branchId
  })
}
