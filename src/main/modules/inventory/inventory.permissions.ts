import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import {
  INVENTORY_PERMISSIONS,
  INVENTORY_PERMISSION_DEFINITIONS
} from './inventory.permission-definitions'
import {
  INVENTORY_RPC_GATE_PERMISSION,
  INVENTORY_RPC_GATE_DEFINITION
} from './inventory.rpc-policy'

export { INVENTORY_PERMISSIONS, INVENTORY_RPC_GATE_PERMISSION }

const manifest = {
  id: 'inventory',
  definitions: [INVENTORY_RPC_GATE_DEFINITION, ...INVENTORY_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest

export default manifest
