// src\main\modules\sales-returns\sales-returns.permissions.ts
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { SALES_RETURNS_DEFINITIONS, SALES_RETURNS_GATE_DEFINITION } from './sales-returns.access'

const manifest = {
  id: 'sales-returns', licenseFeature: 'sales',
  definitions: [SALES_RETURNS_GATE_DEFINITION, ...SALES_RETURNS_DEFINITIONS]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'sales' }
export default manifest
