// src\main\modules\reporting\reporting.integrity.service.ts
import { authorizePrintReport } from './reporting.print-access'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorizePayment, PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { isReportingIntegrityRequest } from '../../../shared/contracts/reporting/report-integrity'
import type { ReportingIntegrityRequest, ReportingIntegritySummary, ReportingIntegritySourceCounts } from
  '../../../shared/contracts/reporting/report-integrity'
import { REPORTING_PERMISSIONS, authorizeReportingSource } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { verifyReportingIntegrityCounts } from './reporting.integrity.logic'

export const reportingIntegrityService = {
  async summary(context: RpcContext, input: ReportingIntegrityRequest, mode: 'online'|'print' = 'online'): Promise<ReportingIntegritySummary> {
    if (!isReportingIntegrityRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = mode==='print'?await authorizePrintReport(context,input,'INTEGRITY'):await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.INTEGRITY_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    if(mode==='online'){
    await authorizeReportingSource(context, input, 'SALES')
    await authorizeReportingSource(context, input, 'PURCHASES')
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.PAYMENTS_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.ACCOUNTING_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    await authorizePayment(context, PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW,
      input.legalEntityId, input.branchId)
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW, input.legalEntityId)
    }
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const date = { gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive) }
      const salesWhere = { ...scope, invoiceDate: date }
      const purchasesWhere = { ...scope, invoiceDate: date }
      const paymentsWhere = { ...scope, paymentDate: date }
      const journalWhere = { ...scope, accountingDate: date }
      const [salesPosted, salesMissing, purchasePosted, purchaseMissing,
        paymentPosted, paymentMissing, salesJournals, salesUnlinked,
        purchaseJournals, purchaseUnlinked, paymentJournals, paymentUnlinked] = await Promise.all([
        tx.salesInvoice.count({ where: { ...salesWhere, status: 'POSTED' } }),
        tx.salesInvoice.count({ where: { ...salesWhere, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }
        ] } }),
        tx.purchaseInvoice.count({ where: { ...purchasesWhere, status: 'POSTED' } }),
        tx.purchaseInvoice.count({ where: { ...purchasesWhere, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }
        ] } }),
        tx.payment.count({ where: { ...paymentsWhere, status: 'POSTED' } }),
        tx.payment.count({ where: { ...paymentsWhere, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }
        ] } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'SALES_INVOICE', status: 'POSTED' } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'SALES_INVOICE',
          status: 'POSTED', salesInvoiceId: null } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'PURCHASE_INVOICE', status: 'POSTED' } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'PURCHASE_INVOICE',
          status: 'POSTED', purchaseInvoiceId: null } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'PAYMENT', status: 'POSTED' } }),
        tx.journalEntry.count({ where: { ...journalWhere, sourceType: 'PAYMENT',
          status: 'POSTED', paymentId: null } })
      ])
      const sales: ReportingIntegritySourceCounts = {
        postedSourceDocuments: salesPosted, postedJournalEntriesBySource: salesJournals,
        sourcePostedMissingEvidence: salesMissing, postedJournalsMissingSourceRelation: salesUnlinked
      }
      const purchases: ReportingIntegritySourceCounts = {
        postedSourceDocuments: purchasePosted, postedJournalEntriesBySource: purchaseJournals,
        sourcePostedMissingEvidence: purchaseMissing, postedJournalsMissingSourceRelation: purchaseUnlinked
      }
      const payments: ReportingIntegritySourceCounts = {
        postedSourceDocuments: paymentPosted, postedJournalEntriesBySource: paymentJournals,
        sourcePostedMissingEvidence: paymentMissing, postedJournalsMissingSourceRelation: paymentUnlinked
      }
      let warnings: ReportingIntegritySummary['warnings']
      try { warnings = verifyReportingIntegrityCounts([sales, purchases, payments]) }
      catch { throw new RpcFault('CONFLICT') }
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), calculationBasis: 'OPERATIONAL_CURRENT',
        sourceDateBases: ['SALES_INVOICE_DATE', 'PURCHASE_INVOICE_DATE', 'PAYMENT_DATE'],
        journalDateBasis: 'ACCOUNTING_DATE', sales, purchases, payments, warnings,
        crossModuleAmountsReconciled: false, sourceToJournalCompletenessVerified: false,
        auditChainVerified: false, financialPostingPerformed: false
      } satisfies ReportingIntegritySummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
