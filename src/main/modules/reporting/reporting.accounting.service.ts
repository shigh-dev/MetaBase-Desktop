// src\main\modules\reporting\reporting.accounting.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { isReportingAccountingRequest } from '../../../shared/contracts/reporting/report-accounting'
import type { ReportingAccountingRequest, ReportingAccountingSummary } from '../../../shared/contracts/reporting/report-accounting'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'

export const reportingAccountingService = {
  async summary(context: RpcContext, input: ReportingAccountingRequest): Promise<ReportingAccountingSummary> {
    if (!isReportingAccountingRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.ACCOUNTING_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, accountingDate: {
          gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive)
        } }
      const [statuses, sources, missing] = await Promise.all([
        tx.journalEntry.groupBy({ by: ['status'], where, _count: { _all: true } }),
        tx.journalEntry.groupBy({ by: ['sourceType'], where, _count: { _all: true } }),
        tx.journalEntry.count({ where: { ...where, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }, { postingHash: null }
        ] } })
      ])
      const total = statuses.reduce((n, row) => n + row._count._all, 0)
      const sourcesTotal = sources.reduce((n, row) => n + row._count._all, 0)
      const postedTotal = statuses.find(row => row.status === 'POSTED')?._count._all ?? 0
      if (![total, sourcesTotal, postedTotal, missing].every(Number.isSafeInteger) ||
          total !== sourcesTotal || missing > postedTotal) throw new RpcFault('CONFLICT')
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'ACCOUNTING_DATE_UTC_INTERVAL_CURRENT_STATUS',
        calculationBasis: 'OPERATIONAL_CURRENT', journalsTotal: total,
        journalsByStatus: statuses.map(row => ({ status: row.status, count: row._count._all })),
        journalsBySource: sources.map(row => ({ source: row.sourceType, count: row._count._all })),
        postedMissingBasicEvidence: missing,
        warnings: [
          'AUDIT_CHAIN_NOT_VERIFIED', 'LEDGER_BALANCES_NOT_VERIFIED',
          'POSTING_ENGINE_NOT_VERIFIED', 'CURRENT_STATUS_NOT_HISTORICAL',
          ...(missing > 0 ? ['POSTED_EVIDENCE_INCOMPLETE' as const] : [])
        ], ledgerBalancesVerified: false, monetaryTotalsVerified: false,
        auditChainVerified: false, postingEngineVerified: false,
        financialPostingPerformed: false
      } satisfies ReportingAccountingSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
