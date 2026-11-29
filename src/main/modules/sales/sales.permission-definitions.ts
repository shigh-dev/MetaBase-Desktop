// src/main/modules/sales/sales.permission-definitions.ts
import type { RpcContext } from '../../platform/ipc/rpc-router'

export const SALES_PERMISSIONS = {
  ORDERS_VIEW: 'sales.orders.view',
  ORDERS_MANAGE: 'sales.orders.manage',
  ORDERS_APPROVE: 'sales.orders.approve',
  ORDERS_CONFIRM: 'sales.orders.confirm',
  ORDERS_LOCAL_CONFIRM: 'sales.orders.local-confirm',
  DELIVERIES_VIEW: 'sales.deliveries.view',
  DELIVERIES_MANAGE: 'sales.deliveries.manage',
  DELIVERIES_POST: 'sales.deliveries.post',
  DELIVERIES_LOCAL_POST: 'sales.deliveries.local-post',
  INVOICES_VIEW: 'sales.invoices.view',
  INVOICES_MANAGE: 'sales.invoices.manage',
  INVOICES_POST: 'sales.invoices.post',
  INTEGRITY_VIEW: 'sales.integrity.view'
} as const

export type SalesPermissionCode = (typeof SALES_PERMISSIONS)[keyof typeof SALES_PERMISSIONS]

const definitions = [
  { code: SALES_PERMISSIONS.ORDERS_VIEW, resource: 'orders', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: SALES_PERMISSIONS.ORDERS_MANAGE, resource: 'orders', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: SALES_PERMISSIONS.ORDERS_APPROVE, resource: 'orders', action: 'approve', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: SALES_PERMISSIONS.ORDERS_CONFIRM, resource: 'orders', action: 'confirm', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: SALES_PERMISSIONS.ORDERS_LOCAL_CONFIRM, resource: 'orders', action: 'local-confirm', riskLevel: 'CRITICAL', canUseOffline: true },
  { code: SALES_PERMISSIONS.DELIVERIES_VIEW, resource: 'deliveries', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: SALES_PERMISSIONS.DELIVERIES_MANAGE, resource: 'deliveries', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: SALES_PERMISSIONS.DELIVERIES_POST, resource: 'deliveries', action: 'post', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: SALES_PERMISSIONS.DELIVERIES_LOCAL_POST, resource: 'deliveries', action: 'local-post', riskLevel: 'CRITICAL', canUseOffline: true },
  { code: SALES_PERMISSIONS.INVOICES_VIEW, resource: 'invoices', action: 'view', riskLevel: 'LOW', canUseOffline: true },
  { code: SALES_PERMISSIONS.INVOICES_MANAGE, resource: 'invoices', action: 'manage', riskLevel: 'HIGH', canUseOffline: true },
  { code: SALES_PERMISSIONS.INVOICES_POST, resource: 'invoices', action: 'post', riskLevel: 'CRITICAL', canUseOffline: false },
  { code: SALES_PERMISSIONS.INTEGRITY_VIEW, resource: 'integrity', action: 'view', riskLevel: 'HIGH', canUseOffline: false }
] as const

export const SALES_PERMISSION_DEFINITIONS = definitions.map((item) => ({
  ...item, module: 'sales' as const, allowedScope: 'BRANCH' as const
}))

export interface SalesActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizeSalesOperation(
  context: RpcContext, permission: SalesPermissionCode,
  legalEntityId: string, branchId: string
): Promise<SalesActor> {
  const { authorizeFeatureOperation } = await import('../../platform/authorization/feature.authorization')
  return authorizeFeatureOperation(context, permission, {
    scope: 'BRANCH', legalEntityId, branchId
  })
}
