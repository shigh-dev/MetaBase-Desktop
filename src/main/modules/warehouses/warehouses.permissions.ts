import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import {
  WAREHOUSE_PERMISSION_DEFINITIONS,
  WAREHOUSE_PERMISSIONS
} from './warehouses.permission-definitions'
import {
  WAREHOUSE_RPC_GATE_DEFINITION,
  WAREHOUSE_RPC_GATE_PERMISSION
} from './warehouses.rpc-policy'

export { WAREHOUSE_PERMISSIONS, WAREHOUSE_RPC_GATE_PERMISSION }

const manifest = {
  id: 'warehouses',
  definitions: [
    WAREHOUSE_RPC_GATE_DEFINITION,
    ...WAREHOUSE_PERMISSION_DEFINITIONS
  ]
} satisfies FeaturePermissionManifest

export default manifest
