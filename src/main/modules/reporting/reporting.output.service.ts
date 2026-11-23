// src\main\modules\reporting\reporting.output.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isReportingOutputInspectRequest } from '../../../shared/contracts/reporting/report-output-readiness'
import type { ReportingOutputInspectRequest, ReportingOutputInspectResult, ReportingOutputWarning } from
  '../../../shared/contracts/reporting/report-output-readiness'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { authorizeSavedReportDraft } from './reporting.saved.access'
import { reportingSavedService } from './reporting.saved.service'

export const reportingOutputService = {
  async inspect(context: RpcContext, input: ReportingOutputInspectRequest): Promise<ReportingOutputInspectResult> {
    if (!isReportingOutputInspectRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const draft = await reportingSavedService.getDraft(context, input)
    if (!draft) throw new RpcFault('ACCESS_DENIED')
    const actor = await authorizeSavedReportDraft(context, input, draft.dataSource)
    await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.SAVED_MANAGE, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { id: input.reportId, tenantId: actor.tenantId,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        ownerMembershipId: actor.membershipId, status: 'DRAFT' as const,
        visibility: 'PRIVATE' as const, isSystemReport: false }
      const report = await tx.savedReport.findFirst({ where, select: {
        id: true, dataSource: true, allowManualExecution: true,
        allowExport: true, allowScheduling: true, allowSharing: true, version: true
      } })
      if (!report) throw new RpcFault('CONFLICT')
      if (report.dataSource !== draft.dataSource || report.version !== draft.version ||
          report.allowManualExecution || report.allowExport || report.allowScheduling ||
          report.allowSharing) throw new RpcFault('CONFLICT')
      const childScope = { tenantId: actor.tenantId, savedReportId: input.reportId }
      const [snapshotRecords, exportRecords, scheduleRecords, latest] = await Promise.all([
        tx.reportSnapshot.count({ where: childScope }),
        tx.reportExport.count({ where: childScope }),
        tx.reportSchedule.count({ where: childScope }),
        tx.reportSnapshot.findFirst({ where: childScope,
          select: { status: true, consistency: true, generatedAt: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
      ])
      if (![snapshotRecords, exportRecords, scheduleRecords].every(n =>
        Number.isSafeInteger(n) && n >= 0)) throw new RpcFault('CONFLICT')
      const warnings: ReportingOutputWarning[] = [
        'DRAFT_NOT_EXECUTABLE', 'REPORT_EXPORT_DISABLED',
        'SNAPSHOT_NOT_VERIFIED', 'AUDIT_CHAIN_NOT_VERIFIED'
      ]
      if (snapshotRecords > 0) warnings.push('EXISTING_SNAPSHOT_REQUIRES_REVIEW')
      if (exportRecords > 0) warnings.push('EXISTING_EXPORT_REQUIRES_REVIEW')
      if (scheduleRecords > 0) warnings.push('EXISTING_SCHEDULE_REQUIRES_REVIEW')
      return {
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        reportId: input.reportId, dataSource: draft.dataSource,
        reportStatus: 'DRAFT', reportVisibility: 'PRIVATE',
        snapshotRecords, exportRecords, scheduleRecords,
        lastSnapshotStatus: latest?.status ?? null,
        lastSnapshotConsistency: latest?.consistency ?? null,
        lastSnapshotGeneratedAt: latest?.generatedAt?.toISOString() ?? null,
        warnings, canExecuteNow: false, canExportNow: false, downloadAuthorized: false,
        snapshotVerified: false, financialTotalsVerified: false,
        auditChainVerified: false
      } satisfies ReportingOutputInspectResult
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
