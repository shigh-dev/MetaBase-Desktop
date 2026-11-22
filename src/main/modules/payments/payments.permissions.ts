// src\main\modules\payments\payments.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import {
  PAYMENTS_PERMISSION_DEFINITIONS,
  PAYMENTS_RPC_GATE_DEFINITION
} from './payments.access'

const manifest = {
  id: 'payments',
  licenseFeature: 'payments',
  definitions: [PAYMENTS_RPC_GATE_DEFINITION, ...PAYMENTS_PERMISSION_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'payments' }

export default manifest
