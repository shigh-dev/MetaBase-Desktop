// src/main/modules/products/products.permissions.ts

import type {
  RpcContext
} from '../../platform/ipc/rpc-router'

import {
  RpcFault
} from '../../platform/ipc/rpc-router'

import type {
  FeaturePermissionManifest
} from '../../platform/permissions/feature-permissions.registry'

export const PRODUCT_PERMISSIONS = {
  VIEW: 'catalog.products.view',
  MANAGE: 'catalog.products.manage',
  VARIANTS_MANAGE: 'catalog.variants.manage',
  BARCODES_MANAGE: 'catalog.barcodes.manage',
  ATTRIBUTES_MANAGE: 'catalog.attributes.manage',
  UNITS_MANAGE: 'catalog.product-units.manage',
  MEDIA_MANAGE: 'catalog.product-media.manage'
} as const

export const PRODUCTS_PERMISSION_DEFINITIONS = [
  {
    code: PRODUCT_PERMISSIONS.VIEW,
    module: 'catalog',
    resource: 'products',
    action: 'view',
    riskLevel: 'LOW'
  },
  {
    code: PRODUCT_PERMISSIONS.MANAGE,
    module: 'catalog',
    resource: 'products',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRODUCT_PERMISSIONS.VARIANTS_MANAGE,
    module: 'catalog',
    resource: 'variants',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRODUCT_PERMISSIONS.BARCODES_MANAGE,
    module: 'catalog',
    resource: 'barcodes',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRODUCT_PERMISSIONS.ATTRIBUTES_MANAGE,
    module: 'catalog',
    resource: 'attributes',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRODUCT_PERMISSIONS.UNITS_MANAGE,
    module: 'catalog',
    resource: 'product-units',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRODUCT_PERMISSIONS.MEDIA_MANAGE,
    module: 'catalog',
    resource: 'product-media',
    action: 'manage',
    riskLevel: 'HIGH'
  }
] as const

export type ProductPermissionCode =
  (typeof PRODUCT_PERMISSIONS)[
    keyof typeof PRODUCT_PERMISSIONS
  ]

const manifest = {
  id: 'products',
  definitions: PRODUCTS_PERMISSION_DEFINITIONS
} satisfies FeaturePermissionManifest

export default manifest

export interface ProductActor {
  userId: string
  tenantId: string
  deviceId: string
}

export async function authorizeProductOperation(
  context: RpcContext,
  permissionCode: ProductPermissionCode
): Promise<ProductActor> {
  if (context.principal.kind !== 'session') {
    throw new RpcFault('ACCESS_DENIED')
  }

  const principal = context.principal

  const {
    requireScopedPermission
  } = await import(
    '../auth/auth.authorization'
  )

  const authenticated =
    await requireScopedPermission(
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