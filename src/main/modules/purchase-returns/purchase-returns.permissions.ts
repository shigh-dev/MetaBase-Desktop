// src\main\modules\purchase-returns\purchase-returns.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { PURCHASE_RETURN_PERMISSIONS, PURCHASE_RETURN_PERMISSION_DEFINITIONS } from
  './purchase-returns.permission-definitions'
import { PURCHASE_RETURNS_RPC_GATE_PERMISSION, PURCHASE_RETURNS_RPC_GATE_DEFINITION } from
  './purchase-returns.rpc-policy'

export { PURCHASE_RETURN_PERMISSIONS, PURCHASE_RETURNS_RPC_GATE_PERMISSION }

const manifest = {
  id: 'purchase-returns',
  licenseFeature: 'purchasing',
  definitions: [PURCHASE_RETURNS_RPC_GATE_DEFINITION, ...PURCHASE_RETURN_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'purchasing' }

export default manifest
