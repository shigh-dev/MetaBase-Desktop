// src\main\modules\reporting\reporting.access.ts
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import type { ReportingBranchScope } from '../../../shared/contracts/reporting/reporting-common'

export const REPORTING_PERMISSIONS = {
  SALES_VIEW: 'reporting.sales.view',
  PURCHASES_VIEW: 'reporting.purchases.view',
  INVENTORY_VIEW: 'reporting.inventory.view',
  POS_VIEW: 'reporting.pos.view', // Historical constant for phase-1 compatibility only; not granted.
  PAYMENTS_VIEW: 'reporting.payments.view',
  ACCOUNTING_VIEW: 'reporting.accounting.view',
  INTEGRITY_VIEW: 'reporting.integrity.view',
  SAVED_MANAGE: 'reporting.saved.manage'
} as const

export type ReportingPermission = typeof REPORTING_PERMISSIONS[keyof typeof REPORTING_PERMISSIONS]
export const REPORTING_RPC_GATE_PERMISSION = 'reporting.rpc.access' as const
export const REPORTING_RPC_GATE_DEFINITION = {
  code: REPORTING_RPC_GATE_PERMISSION, module: 'reporting', resource: 'rpc',
  action: 'access', riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: false
} as const

const definitions = [
  ['sales', 'view', 'HIGH'], ['purchases', 'view', 'HIGH'],
  ['inventory', 'view', 'HIGH'], ['pos', 'view', 'HIGH'],
  ['payments', 'view', 'HIGH'], ['accounting', 'view', 'HIGH'],
  ['integrity', 'view', 'HIGH'], ['saved', 'manage', 'CRITICAL']
] as const

export const REPORTING_PERMISSION_DEFINITIONS = Object.values(REPORTING_PERMISSIONS)
  .flatMap((code, i) => code === REPORTING_PERMISSIONS.POS_VIEW ? [] : [{
    code, module: 'reporting' as const,
    resource: definitions[i]![0], action: definitions[i]![1], riskLevel: definitions[i]![2],
    allowedScope: 'BRANCH' as const, canUseOffline: false
  }])

export async function authorizeReportingSource(
  context: RpcContext,
  scope: ReportingBranchScope,
  source: 'SALES' | 'PURCHASES'
): Promise<AuthorizedFeatureActor> {
  const permission = source === 'SALES'
    ? REPORTING_PERMISSIONS.SALES_VIEW : REPORTING_PERMISSIONS.PURCHASES_VIEW
  const actor = await authorizeFeatureOperation(context, permission, {
    scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
  })
  if (source === 'SALES') {
    await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      scope.legalEntityId, scope.branchId)
  } else {
    await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      scope.legalEntityId, scope.branchId)
  }
  return actor
}

/** Separate offline-capable read grants. Existing reporting permissions and online RPC gate are unchanged. */
export const REPORTING_PRINT_PERMISSIONS={
  SALES:'reporting.sales.print',PURCHASES:'reporting.purchases.print',INVENTORY:'reporting.inventory.print',
  PAYMENTS:'reporting.payments.print',ACCOUNTING:'reporting.accounting.print',INTEGRITY:'reporting.integrity.print'
} as const
export type ReportingPrintKind=keyof typeof REPORTING_PRINT_PERMISSIONS
export const REPORTING_PRINT_DEFINITIONS=Object.entries(REPORTING_PRINT_PERMISSIONS).map(([resource,code])=>({
  code,module:'reporting',resource:resource.toLowerCase(),action:'print',riskLevel:'HIGH' as const,allowedScope:'BRANCH' as const,canUseOffline:true
}))
