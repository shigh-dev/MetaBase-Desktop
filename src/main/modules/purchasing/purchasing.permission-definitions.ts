// src/main/modules/purchasing/purchasing.permission-definitions.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'

export const PURCHASING_PERMISSIONS = {
  ORDERS_VIEW: 'purchasing.orders.view',
  ORDERS_MANAGE: 'purchasing.orders.manage',
  ORDERS_APPROVE: 'purchasing.orders.approve',
  RECEIPTS_VIEW: 'purchasing.receipts.view',
  RECEIPTS_MANAGE: 'purchasing.receipts.manage',
  RECEIPTS_POST: 'purchasing.receipts.post',
  RECEIPTS_LOCAL: 'purchasing.receipts.local',
  INVOICES_VIEW: 'purchasing.invoices.view',
  INVOICES_MANAGE: 'purchasing.invoices.manage',
  INVOICES_POST: 'purchasing.invoices.post',
  INVOICES_LOCAL: 'purchasing.invoices.local',
  INTEGRITY_VIEW: 'purchasing.integrity.view'
} as const

export type PurchasingPermissionCode =
  (typeof PURCHASING_PERMISSIONS)[keyof typeof PURCHASING_PERMISSIONS]

const definitions = [
  { code: PURCHASING_PERMISSIONS.ORDERS_VIEW, resource: 'orders', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.ORDERS_MANAGE, resource: 'orders', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.ORDERS_APPROVE, resource: 'orders', action: 'approve', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: PURCHASING_PERMISSIONS.RECEIPTS_VIEW, resource: 'receipts', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.RECEIPTS_MANAGE, resource: 'receipts', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.RECEIPTS_LOCAL, resource: 'receipts', action: 'local', riskLevel: 'CRITICAL', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.RECEIPTS_POST, resource: 'receipts', action: 'post', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: PURCHASING_PERMISSIONS.INVOICES_VIEW, resource: 'invoices', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.INVOICES_MANAGE, resource: 'invoices', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.INVOICES_LOCAL, resource: 'invoices', action: 'local', riskLevel: 'CRITICAL', canUseOffline: true },
  { code: PURCHASING_PERMISSIONS.INVOICES_POST, resource: 'invoices', action: 'post', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: PURCHASING_PERMISSIONS.INTEGRITY_VIEW, resource: 'integrity', action: 'view', riskLevel: 'HIGH', canUseOffline: false }
] as const

export const PURCHASING_PERMISSION_DEFINITIONS = definitions.map((definition) => ({
  ...definition,
  module: 'purchasing' as const,
  allowedScope: 'BRANCH' as const
}))

export interface PurchasingActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizePurchasingOperation(
  context: RpcContext, permission: PurchasingPermissionCode,
  legalEntityId: string, branchId: string
): Promise<PurchasingActor> {
  const { authorizeFeatureOperation } = await import('../../platform/authorization/feature.authorization')
  return authorizeFeatureOperation(context, permission, {
    scope: 'BRANCH', legalEntityId, branchId
  })
}
