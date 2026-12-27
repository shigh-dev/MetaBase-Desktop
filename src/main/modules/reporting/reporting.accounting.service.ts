// src/main/modules/reporting/reporting.accounting.service.ts
import { authorizePrintReport } from './reporting.print-access'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { isReportingAccountingRequest } from '../../../shared/contracts/reporting/report-accounting'
import type { ReportingAccountingRequest, ReportingAccountingSummary } from
  '../../../shared/contracts/reporting/report-accounting'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { summarizeAccountingJournalGroups } from './reporting.accounting.logic'
import { requireReportingActiveScope } from './reporting.scope'

/** Read-only operational journal counts; never certifies or changes posted ledger amounts. */
export const reportingAccountingService = {
  async summary(context: RpcContext, input: ReportingAccountingRequest, mode: 'online'|'print' = 'online'): Promise<ReportingAccountingSummary> {
    if (!isReportingAccountingRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = mode==='print'?await authorizePrintReport(context,input,'ACCOUNTING'):await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.ACCOUNTING_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    if(mode==='online'){
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW, input.legalEntityId)
    }
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where: Prisma.JournalEntryWhereInput = {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId,
        accountingDate: { gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive) }
      }
      // One bounded group-by (status + source) instead of two independent group-bys.
      // Queries run sequentially on one transaction connection, avoiding parallel I/O.
      const grouped = await tx.journalEntry.groupBy({
        by: ['status', 'sourceType'], where, _count: { _all: true }
      })
      const missing = await tx.journalEntry.count({ where: {
        ...where, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }, { postingHash: null }
        ]
      } })
      let counts: ReturnType<typeof summarizeAccountingJournalGroups>
      try {
        counts = summarizeAccountingJournalGroups(grouped.map(row => ({
          status: row.status, sourceType: row.sourceType, count: row._count._all
        })))
      } catch { throw new RpcFault('CONFLICT') }
      if (!Number.isSafeInteger(missing) || missing < 0 ||
          missing > counts.postedCurrentStatusTotal) throw new RpcFault('CONFLICT')
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'ACCOUNTING_DATE_UTC_INTERVAL_CURRENT_STATUS',
        calculationBasis: 'OPERATIONAL_CURRENT', journalsTotal: counts.journalsTotal,
        journalsByStatus: counts.journalsByStatus,
        journalsBySource: counts.journalsBySource,
        postedMissingBasicEvidence: missing,
        warnings: [
          'AUDIT_CHAIN_NOT_VERIFIED', 'LEDGER_BALANCES_NOT_VERIFIED',
          'POSTING_ENGINE_NOT_VERIFIED', 'CURRENT_STATUS_NOT_HISTORICAL',
          ...(missing > 0 ? ['POSTED_EVIDENCE_INCOMPLETE' as const] : [])
        ],
        ledgerBalancesVerified: false, monetaryTotalsVerified: false,
        auditChainVerified: false, postingEngineVerified: false,
        financialPostingPerformed: false
      } satisfies ReportingAccountingSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
