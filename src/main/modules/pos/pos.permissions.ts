// src\main\modules\pos\pos.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { POS_PERMISSION_DEFINITIONS, POS_RPC_GATE_DEFINITION } from './pos.access'

const manifest = {
  id: 'pos', licenseFeature: 'pos',
  definitions: [POS_RPC_GATE_DEFINITION, ...POS_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'pos' }
export default manifest
