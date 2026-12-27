// src\main\modules\reporting\reporting.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { REPORTING_PERMISSION_DEFINITIONS, REPORTING_RPC_GATE_DEFINITION, REPORTING_PRINT_DEFINITIONS } from './reporting.access'

const manifest = {
  id: 'reporting', licenseFeature: 'reporting',
  definitions: [REPORTING_RPC_GATE_DEFINITION, ...REPORTING_PERMISSION_DEFINITIONS, ...REPORTING_PRINT_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'reporting' }

export default manifest
