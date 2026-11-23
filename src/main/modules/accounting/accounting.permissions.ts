// src\main\modules\accounting\accounting.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { ACCOUNTING_PERMISSION_DEFINITIONS, ACCOUNTING_RPC_GATE_DEFINITION } from './accounting.access'

const manifest = {
  id: 'accounting',
  licenseFeature: 'accounting',
  definitions: [ACCOUNTING_RPC_GATE_DEFINITION, ...ACCOUNTING_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'accounting' }

export default manifest
