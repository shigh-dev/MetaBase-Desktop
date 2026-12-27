// src\main\modules\reporting\reporting.purchases.service.ts
import { authorizePrintReport } from './reporting.print-access'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isReportingPurchasesRequest } from '../../../shared/contracts/reporting/report-purchases'
import type { ReportingPurchasesRequest, ReportingPurchasesSummary } from '../../../shared/contracts/reporting/report-purchases'
import { authorizeReportingSource } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { reportingWarnings } from './reporting.evidence'

export const reportingPurchasesService = {
  async summary(ctx: RpcContext, input: ReportingPurchasesRequest, mode: 'online'|'print' = 'online'): Promise<ReportingPurchasesSummary> {
    if (!isReportingPurchasesRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = mode==='print'?await authorizePrintReport(ctx,input,'PURCHASES'):await authorizeReportingSource(ctx, input, 'PURCHASES')
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, invoiceDate: {
          gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive)
        } }
      const [total, draft, pending, approved, posted, voided, cancelled, missing] =
        await Promise.all([
          tx.purchaseInvoice.count({ where }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'DRAFT' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'PENDING_APPROVAL' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'APPROVED' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'POSTED' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'VOIDED' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'CANCELLED' } }),
          tx.purchaseInvoice.count({ where: { ...where, status: 'POSTED', OR: [
            { postedAt: null }, { postedById: null }
          ] } })
        ])
      if (total !== draft + pending + approved + posted + voided + cancelled ||
          missing > posted) throw new RpcFault('CONFLICT')
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'INVOICE_DATE_UTC_INTERVAL',
        calculationBasis: 'OPERATIONAL_CURRENT', invoicesTotal: total,
        invoicesDraft: draft, invoicesPendingApproval: pending,
        invoicesApproved: approved, invoicesPosted: posted,
        invoicesVoided: voided, invoicesCancelled: cancelled,
        postedMissingBasicEvidence: missing, warnings: reportingWarnings(missing),
        financialPostingPerformed: false, monetaryTotalsVerified: false,
        auditChainVerified: false
      } satisfies ReportingPurchasesSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
