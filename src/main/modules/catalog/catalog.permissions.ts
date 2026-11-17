// src/main/modules/catalog/catalog.permissions.ts

import type {
  RpcContext
} from '../../platform/ipc/rpc-router'

import { RpcFault } from '../../platform/ipc/rpc-router'

import {
  CATALOG_PERMISSIONS
} from '../../../shared/contracts/catalog'

import {
  requireScopedPermission
} from '../auth/auth.authorization'

export const CATALOG_PERMISSION_DEFINITIONS = [
  {
    code: CATALOG_PERMISSIONS.VIEW,
    module: 'catalog',
    resource: 'catalog',
    action: 'view',
    riskLevel: 'LOW'
  },
  {
    code: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
    module: 'catalog',
    resource: 'categories',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: CATALOG_PERMISSIONS.BRANDS_MANAGE,
    module: 'catalog',
    resource: 'brands',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: CATALOG_PERMISSIONS.UNITS_MANAGE,
    module: 'catalog',
    resource: 'units',
    action: 'manage',
    riskLevel: 'HIGH'
  }
] as const

export type CatalogPermissionCode =
  (typeof CATALOG_PERMISSION_DEFINITIONS)[number]['code']

export interface CatalogActor {
  userId: string
  tenantId: string
  deviceId: string
}

export async function authorizeCatalogOperation(
  context: RpcContext,
  permissionCode: CatalogPermissionCode
): Promise<CatalogActor> {
  if (context.principal.kind !== 'session') {
    throw new RpcFault('ACCESS_DENIED')
  }

  const principal = context.principal

  const authenticated = await requireScopedPermission(
    context.senderId,
    permissionCode,
    {
      scope: 'TENANT',
      tenantId: principal.tenantId
    }
  )

  if (
    authenticated.userId !== principal.userId ||
    authenticated.tenantId !== principal.tenantId ||
    authenticated.deviceId !== principal.deviceId ||
    authenticated.sessionId !== principal.sessionId
  ) {
    throw new RpcFault('ACCESS_DENIED')
  }

  return {
    userId: authenticated.userId,
    tenantId: authenticated.tenantId,
    deviceId: authenticated.deviceId
  }
}