// src/main/modules/pricing/pricing.permissions.ts

import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  FeaturePermissionManifest
} from '../../platform/permissions/feature-permissions.registry'

export const PRICING_PERMISSIONS = {
  VIEW: 'pricing.view',
  CURRENCIES_VIEW: 'pricing.currencies.view',
  CURRENCIES_CREATE: 'pricing.currencies.create',
  LISTS_MANAGE: 'pricing.lists.manage',
  ITEMS_MANAGE: 'pricing.items.manage',
  CHANGES_VIEW: 'pricing.changes.view',
  QUOTE: 'pricing.quote.calculate'
} as const

export const PRICING_PERMISSION_DEFINITIONS = [
  {
    code: PRICING_PERMISSIONS.VIEW,
    module: 'pricing',
    resource: 'pricing',
    action: 'view',
    riskLevel: 'LOW'
  },
  {
    code: PRICING_PERMISSIONS.CURRENCIES_VIEW,
    module: 'pricing',
    resource: 'currencies',
    action: 'view',
    riskLevel: 'LOW'
  },
  {
    code: PRICING_PERMISSIONS.CURRENCIES_CREATE,
    module: 'pricing',
    resource: 'currencies',
    action: 'create',
    riskLevel: 'HIGH',
    allowedScope: 'TENANT'
  },
  {
    code: PRICING_PERMISSIONS.LISTS_MANAGE,
    module: 'pricing',
    resource: 'lists',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRICING_PERMISSIONS.ITEMS_MANAGE,
    module: 'pricing',
    resource: 'items',
    action: 'manage',
    riskLevel: 'HIGH'
  },
  {
    code: PRICING_PERMISSIONS.CHANGES_VIEW,
    module: 'pricing',
    resource: 'changes',
    action: 'view',
    riskLevel: 'MEDIUM'
  },
  {
    code: PRICING_PERMISSIONS.QUOTE,
    module: 'pricing',
    resource: 'quote',
    action: 'calculate',
    riskLevel: 'LOW'
  }
] as const

export type PricingPermissionCode =
  (typeof PRICING_PERMISSIONS)[keyof typeof PRICING_PERMISSIONS]

const manifest = {
  id: 'pricing',
  definitions: PRICING_PERMISSION_DEFINITIONS
} satisfies FeaturePermissionManifest

export default manifest

export interface PricingActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizePricingOperation(
  context: RpcContext,
  permissionCode: PricingPermissionCode,
  legalEntityId?: string | null
): Promise<PricingActor> {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )

  return authorizeFeatureOperation(
    context,
    permissionCode,
    legalEntityId == null
      ? { scope: 'TENANT' }
      : { scope: 'LEGAL_ENTITY', legalEntityId }
  )
}
