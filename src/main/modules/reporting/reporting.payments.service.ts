// src\main\modules\reporting\reporting.payments.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePayment, PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { isReportingPaymentsRequest } from '../../../shared/contracts/reporting/report-payments'
import type { ReportingPaymentsRequest, ReportingPaymentsSummary } from '../../../shared/contracts/reporting/report-payments'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { reportingWarnings } from './reporting.evidence'

export const reportingPaymentsService = {
  async summary(context: RpcContext, input: ReportingPaymentsRequest): Promise<ReportingPaymentsSummary> {
    if (!isReportingPaymentsRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.PAYMENTS_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    await authorizePayment(context, PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW,
      input.legalEntityId, input.branchId)
    await authorizePayment(context, PAYMENTS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { tenantId: actor.tenantId,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        paymentDate: { gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive) } }
      const cashMethod = { method: { is: { type: 'CASH' as const } } }
      const [statuses, directions, settlements, missingEvidence, cashTotal, cashPosted] =
        await Promise.all([
          tx.payment.groupBy({ by: ['status'], where, _count: { _all: true } }),
          tx.payment.groupBy({ by: ['direction'], where, _count: { _all: true } }),
          tx.payment.groupBy({ by: ['settlementStatus'], where, _count: { _all: true } }),
          tx.payment.count({ where: { ...where, status: 'POSTED', OR: [
            { postedAt: null }, { postedById: null }
          ] } }),
          tx.payment.count({ where: { ...where, ...cashMethod } }),
          tx.payment.count({ where: { ...where, ...cashMethod, status: 'POSTED' } })
        ])
      const total = statuses.reduce((sum, row) => sum + row._count._all, 0)
      const directionTotal = directions.reduce((sum, row) => sum + row._count._all, 0)
      const settlementTotal = settlements.reduce((sum, row) => sum + row._count._all, 0)
      const postedTotal = statuses.find(row => row.status === 'POSTED')?._count._all ?? 0
      if (![total, directionTotal, settlementTotal, postedTotal, cashTotal, cashPosted]
        .every(Number.isSafeInteger) || total !== directionTotal ||
          total !== settlementTotal || missingEvidence > postedTotal ||
          cashPosted > cashTotal || cashTotal > total) throw new RpcFault('CONFLICT')
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'PAYMENT_DATE_UTC_INTERVAL_CURRENT_STATUS',
        calculationBasis: 'OPERATIONAL_CURRENT', paymentsTotal: total,
        paymentsByStatus: statuses.map(row => ({ status: row.status, count: row._count._all })),
        paymentsByDirection: directions.map(row => ({ direction: row.direction, count: row._count._all })),
        paymentsBySettlement: settlements.map(row => ({ status: row.settlementStatus, count: row._count._all })),
        postedMissingBasicEvidence: missingEvidence,
        cashMethodPaymentsTotal: cashTotal, cashMethodPaymentsPosted: cashPosted,
        warnings: reportingWarnings(missingEvidence), cashDrawerBalanceVerified: false,
        bankBalanceVerified: false, settlementVerified: false,
        monetaryTotalsVerified: false, auditChainVerified: false,
        financialPostingPerformed: false
      } satisfies ReportingPaymentsSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
