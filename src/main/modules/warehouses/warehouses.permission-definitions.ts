import type { RpcContext } from '../../platform/ipc/rpc-router'

export const WAREHOUSE_PERMISSIONS = {
  VIEW: 'warehouses.view',
  MANAGE: 'warehouses.manage',
  STATUS_MANAGE: 'warehouses.status.manage',
  LOCATIONS_VIEW: 'warehouses.locations.view',
  LOCATIONS_MANAGE: 'warehouses.locations.manage',
  BINS_VIEW: 'warehouses.bins.view',
  BINS_MANAGE: 'warehouses.bins.manage',
  SENSITIVE_VIEW: 'warehouses.sensitive.view',
  SENSITIVE_MANAGE: 'warehouses.sensitive.manage'
} as const

export type WarehousePermissionCode =
  (typeof WAREHOUSE_PERMISSIONS)[keyof typeof WAREHOUSE_PERMISSIONS]

export const WAREHOUSE_PERMISSION_DEFINITIONS = [
  {
    code: WAREHOUSE_PERMISSIONS.VIEW,
    module: 'warehouses',
    resource: 'warehouses',
    action: 'view',
    riskLevel: 'LOW',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.MANAGE,
    module: 'warehouses',
    resource: 'warehouses',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
    module: 'warehouses',
    resource: 'status',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.LOCATIONS_VIEW,
    module: 'warehouses',
    resource: 'storage-locations',
    action: 'view',
    riskLevel: 'LOW',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.LOCATIONS_MANAGE,
    module: 'warehouses',
    resource: 'storage-locations',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.BINS_VIEW,
    module: 'warehouses',
    resource: 'storage-bins',
    action: 'view',
    riskLevel: 'LOW',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.BINS_MANAGE,
    module: 'warehouses',
    resource: 'storage-bins',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.SENSITIVE_VIEW,
    module: 'warehouses',
    resource: 'sensitive',
    action: 'view',
    riskLevel: 'HIGH',
    allowedScope: 'BRANCH',
    canUseOffline: true
  },
  {
    code: WAREHOUSE_PERMISSIONS.SENSITIVE_MANAGE,
    module: 'warehouses',
    resource: 'sensitive',
    action: 'manage',
    riskLevel: 'CRITICAL',
    allowedScope: 'BRANCH',
    canUseOffline: true
  }
] as const

export interface WarehouseActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizeWarehouseOperation(
  context: RpcContext,
  permissionCode: WarehousePermissionCode,
  legalEntityId: string,
  branchId: string
): Promise<WarehouseActor> {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )
  return authorizeFeatureOperation(context, permissionCode, {
    scope: 'BRANCH',
    legalEntityId,
    branchId
  })
}
