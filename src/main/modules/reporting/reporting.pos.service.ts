// src\main\modules\reporting\reporting.pos.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePos, POS_PERMISSIONS } from '../pos/pos.access'
import { isReportingPosRequest } from '../../../shared/contracts/reporting/report-pos'
import type { ReportingPosRequest, ReportingPosSummary } from '../../../shared/contracts/reporting/report-pos'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { reportingWarnings } from './reporting.evidence'

export const reportingPosService = {
  async summary(context: RpcContext, input: ReportingPosRequest): Promise<ReportingPosSummary> {
    if (!isReportingPosRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.POS_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    await authorizePos(context, POS_PERMISSIONS.SESSIONS_VIEW,
      input.legalEntityId, input.branchId)
    await authorizePos(context, POS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const from = new Date(input.fromInclusive)
      const to = new Date(input.toExclusive)
      const sessionsWhere = { ...scope, businessDate: { gte: from, lt: to } }
      const cashWhere = { ...scope, occurredAt: { gte: from, lt: to } }
      const postedCashWhere = { ...cashWhere, status: 'POSTED' as const }
      const [sessions, cashStatuses, cashDirections, cashTypes, missingTimestamp] =
        await Promise.all([
          tx.posSession.groupBy({ by: ['status'], where: sessionsWhere, _count: { _all: true } }),
          tx.cashDrawerMovement.groupBy({ by: ['status'], where: cashWhere, _count: { _all: true } }),
          tx.cashDrawerMovement.groupBy({ by: ['direction'], where: postedCashWhere, _count: { _all: true } }),
          tx.cashDrawerMovement.groupBy({ by: ['type'], where: postedCashWhere, _count: { _all: true } }),
          tx.cashDrawerMovement.count({ where: { ...postedCashWhere, postedAt: null } })
        ])
      const sessionsTotal = sessions.reduce((sum, row) => sum + row._count._all, 0)
      const cashTotal = cashStatuses.reduce((sum, row) => sum + row._count._all, 0)
      const postedCashTotal = cashStatuses.find(row => row.status === 'POSTED')?._count._all ?? 0
      const directionTotal = cashDirections.reduce((sum, row) => sum + row._count._all, 0)
      const typeTotal = cashTypes.reduce((sum, row) => sum + row._count._all, 0)
      if (![sessionsTotal, cashTotal, postedCashTotal, directionTotal, typeTotal]
        .every(Number.isSafeInteger) || postedCashTotal !== directionTotal ||
          postedCashTotal !== typeTotal || missingTimestamp > postedCashTotal) {
        throw new RpcFault('CONFLICT')
      }
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(),
        sessionDateBasis: 'BUSINESS_DATE_UTC_INTERVAL_CURRENT_STATUS',
        cashDateBasis: 'CASH_MOVEMENT_OCCURRED_AT_UTC_INTERVAL_CURRENT_STATUS',
        calculationBasis: 'OPERATIONAL_CURRENT', sessionsTotal,
        sessionsByStatus: sessions.map(row => ({ status: row.status, count: row._count._all })),
        cashMovementsTotal: cashTotal,
        cashByStatus: cashStatuses.map(row => ({ status: row.status, count: row._count._all })),
        postedCashByDirection: cashDirections.map(row => ({ direction: row.direction, count: row._count._all })),
        postedCashByType: cashTypes.map(row => ({ type: row.type, count: row._count._all })),
        postedCashMissingTimestamp: missingTimestamp, warnings: reportingWarnings(missingTimestamp),
        cashBalanceVerified: false, cashAmountsAggregated: false,
        auditChainVerified: false, financialPostingPerformed: false
      } satisfies ReportingPosSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
