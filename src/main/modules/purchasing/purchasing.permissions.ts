// src\main\modules\purchasing\purchasing.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { PURCHASING_PERMISSIONS, PURCHASING_PERMISSION_DEFINITIONS } from './purchasing.permission-definitions'
import { PURCHASING_RPC_GATE_PERMISSION, PURCHASING_RPC_GATE_DEFINITION } from './purchasing.rpc-policy'

export { PURCHASING_PERMISSIONS, PURCHASING_RPC_GATE_PERMISSION }

const manifest = {
  id: 'purchasing',
  definitions: [PURCHASING_RPC_GATE_DEFINITION, ...PURCHASING_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest

export default manifest
