// src\main\modules\reporting\reporting.inventory.service.ts
import { authorizePrintReport } from './reporting.print-access'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { isReportingInventoryRequest } from '../../../shared/contracts/reporting/report-inventory'
import type { ReportingInventoryRequest, ReportingInventorySummary } from '../../../shared/contracts/reporting/report-inventory'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { reportingWarnings } from './reporting.evidence'

export const reportingInventoryService = {
  async summary(context: RpcContext, input: ReportingInventoryRequest, mode: 'online'|'print' = 'online'): Promise<ReportingInventorySummary> {
    if (!isReportingInventoryRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = mode==='print'?await authorizePrintReport(context,input,'INVENTORY'):await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.INVENTORY_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    if(mode==='online'){
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW,
      input.legalEntityId, input.branchId)
    }
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      await requireReportingActiveScope(tx, actor, input)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const where = { ...scope, postedAt: {
        gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive)
      } }
      const [movements, balances, unlinkedReversals] = await Promise.all([
        tx.stockMovement.groupBy({ by: ['movementType'], where, _count: { _all: true } }),
        tx.stockBalance.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
        tx.stockMovement.count({ where: { ...where, movementType: 'REVERSAL',
          reversesMovementId: null } })
      ])
      const movementTotal = movements.reduce((sum, row) => sum + row._count._all, 0)
      const balanceTotal = balances.reduce((sum, row) => sum + row._count._all, 0)
      const balanceNeedsReview = balances.reduce((sum, row) =>
        sum + (row.status === 'CURRENT' ? 0 : row._count._all), 0)
      if (!Number.isSafeInteger(movementTotal) || !Number.isSafeInteger(balanceTotal) ||
          unlinkedReversals > movementTotal || balanceNeedsReview > balanceTotal) {
        throw new RpcFault('CONFLICT')
      }
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'STOCK_MOVEMENT_POSTED_AT_UTC_INTERVAL',
        balanceDateBasis: 'CURRENT_PROJECTION_NOT_PERIOD_FILTERED',
        calculationBasis: 'OPERATIONAL_CURRENT', movementsTotal: movementTotal,
        movementsByType: movements.map(row => ({ type: row.movementType, count: row._count._all })),
        unlinkedReversalMovements: unlinkedReversals, balanceRowsTotal: balanceTotal,
        balanceRowsByStatus: balances.map(row => ({ status: row.status, count: row._count._all })),
        balanceRowsRequiringReview: balanceNeedsReview,
        warnings: reportingWarnings(unlinkedReversals), stockQuantitiesAggregated: false,
        inventoryValuationVerified: false, auditChainVerified: false,
        financialPostingPerformed: false
      } satisfies ReportingInventorySummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
