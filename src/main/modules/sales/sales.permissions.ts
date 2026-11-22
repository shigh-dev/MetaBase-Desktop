// src\main\modules\sales\sales.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { SALES_PERMISSIONS, SALES_PERMISSION_DEFINITIONS } from './sales.permission-definitions'
import { SALES_RPC_GATE_PERMISSION, SALES_RPC_GATE_DEFINITION } from './sales.rpc-policy'

export { SALES_PERMISSIONS, SALES_RPC_GATE_PERMISSION }

const manifest = {
  id: 'sales',
  licenseFeature: 'sales',
  definitions: [SALES_RPC_GATE_DEFINITION, ...SALES_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'sales' }

export default manifest
