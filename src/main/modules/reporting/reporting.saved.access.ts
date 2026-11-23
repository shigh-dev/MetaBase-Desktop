// src\main\modules\reporting\reporting.saved.access.ts
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizePayment, PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { authorizePos, POS_PERMISSIONS } from '../pos/pos.access'
import type { ReportingBranchScope } from '../../../shared/contracts/reporting/reporting-common'
import type { ReportingDraftSource } from '../../../shared/contracts/reporting/saved-reports'
import { REPORTING_PERMISSIONS, authorizeReportingSource } from './reporting.access'

export async function authorizeSavedReportDraft(
  context: RpcContext, scope: ReportingBranchScope, source: ReportingDraftSource
): Promise<AuthorizedFeatureActor> {
  const actor = await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.SAVED_MANAGE, {
    scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
  })
  if (source === 'SALES' || source === 'PURCHASES') {
    await authorizeReportingSource(context, scope, source)
  } else if (source === 'INVENTORY') {
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.INVENTORY_VIEW, {
      scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
    })
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      scope.legalEntityId, scope.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      scope.legalEntityId, scope.branchId)
  } else if (source === 'POS') {
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.POS_VIEW, {
      scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
    })
    await authorizePos(context, POS_PERMISSIONS.SESSIONS_VIEW, scope.legalEntityId, scope.branchId)
    await authorizePos(context, POS_PERMISSIONS.CASH_VIEW, scope.legalEntityId, scope.branchId)
  } else if (source === 'PAYMENTS') {
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.PAYMENTS_VIEW, {
      scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
    })
    await authorizePayment(context, PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW,
      scope.legalEntityId, scope.branchId)
    await authorizePayment(context, PAYMENTS_PERMISSIONS.CASH_VIEW,
      scope.legalEntityId, scope.branchId)
  } else {
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.ACCOUNTING_VIEW, {
      scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
    })
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, scope.legalEntityId)
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW, scope.legalEntityId)
  }
  return actor
}
