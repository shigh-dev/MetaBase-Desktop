// src/main/modules/tax/tax.permissions.ts
// Permission declaration is auto-discovered by the shared feature gateway.

import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  FeaturePermissionManifest
} from '../../platform/permissions/feature-permissions.registry'

export const TAX_PERMISSIONS = {
  VIEW: 'tax.view',
  CATEGORIES_VIEW: 'tax.categories.view',
  CATEGORIES_MANAGE: 'tax.categories.manage',
  RATES_VIEW: 'tax.rates.view',
  RATES_MANAGE: 'tax.rates.manage',
  RULES_VIEW: 'tax.rules.view',
  RULES_MANAGE: 'tax.rules.manage',
  EXEMPTIONS_VIEW: 'tax.exemptions.view',
  EXEMPTIONS_MANAGE: 'tax.exemptions.manage',
  CALCULATE: 'tax.calculate'
} as const

export const TAX_PERMISSION_DEFINITIONS = [
  { code: TAX_PERMISSIONS.VIEW, module: 'tax', resource: 'tax', action: 'view', riskLevel: 'LOW' },
  { code: TAX_PERMISSIONS.CATEGORIES_VIEW, module: 'tax', resource: 'categories', action: 'view', riskLevel: 'LOW' },
  { code: TAX_PERMISSIONS.CATEGORIES_MANAGE, module: 'tax', resource: 'categories', action: 'manage', riskLevel: 'HIGH' },
  { code: TAX_PERMISSIONS.RATES_VIEW, module: 'tax', resource: 'rates', action: 'view', riskLevel: 'LOW' },
  { code: TAX_PERMISSIONS.RATES_MANAGE, module: 'tax', resource: 'rates', action: 'manage', riskLevel: 'HIGH' },
  { code: TAX_PERMISSIONS.RULES_VIEW, module: 'tax', resource: 'rules', action: 'view', riskLevel: 'LOW' },
  { code: TAX_PERMISSIONS.RULES_MANAGE, module: 'tax', resource: 'rules', action: 'manage', riskLevel: 'HIGH' },
  { code: TAX_PERMISSIONS.EXEMPTIONS_VIEW, module: 'tax', resource: 'exemptions', action: 'view', riskLevel: 'MEDIUM' },
  { code: TAX_PERMISSIONS.EXEMPTIONS_MANAGE, module: 'tax', resource: 'exemptions', action: 'manage', riskLevel: 'CRITICAL' },
  { code: TAX_PERMISSIONS.CALCULATE, module: 'tax', resource: 'tax', action: 'calculate', riskLevel: 'LOW' }
] as const

export type TaxPermissionCode =
  (typeof TAX_PERMISSIONS)[keyof typeof TAX_PERMISSIONS]


const manifest = {
  id: 'tax',
  licenseFeature: 'pricing',
  definitions: TAX_PERMISSION_DEFINITIONS
} satisfies FeaturePermissionManifest & { readonly licenseFeature: string }

export default manifest

export async function authorizeTaxOperation(
  context: RpcContext,
  code: TaxPermissionCode
) {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )
  return authorizeFeatureOperation(context, code)
}
