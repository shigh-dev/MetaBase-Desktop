// src/main/modules/dashboard/dashboard.permissions.ts

import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'

export const DASHBOARD_RPC_GATE_PERMISSION = 'dashboard.rpc.access' as const

export const DASHBOARD_PERMISSIONS = {
  OVERVIEW_VIEW: 'dashboard.overview.view',
  BRANCH_ANALYTICS_VIEW: 'dashboard.branches.view'
} as const

const manifest = {
  id: 'dashboard',
  licenseFeature: 'dashboard',
  definitions: [
    {
      code: DASHBOARD_RPC_GATE_PERMISSION,
      module: 'dashboard',
      resource: 'rpc',
      action: 'access',
      riskLevel: 'LOW',
      allowedScope: 'TENANT',
      canUseOffline: true
    },
    {
      code: DASHBOARD_PERMISSIONS.OVERVIEW_VIEW,
      module: 'dashboard',
      resource: 'overview',
      action: 'view',
      riskLevel: 'LOW',
      allowedScope: 'BRANCH',
      canUseOffline: true
    },
    {
      code: DASHBOARD_PERMISSIONS.BRANCH_ANALYTICS_VIEW,
      module: 'dashboard',
      resource: 'branches',
      action: 'view',
      riskLevel: 'HIGH',
      allowedScope: 'LEGAL_ENTITY',
      canUseOffline: true
    }
  ]
} satisfies FeaturePermissionManifest & { readonly licenseFeature: 'dashboard' }

export default manifest
