// src\main\modules\reporting\reporting.saved.service.ts
import { randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { reportingObject, reportingUtc } from '../../../shared/contracts/reporting/reporting-common'
import { isSavedReportDraftCreateRequest, isSavedReportDraftGetRequest,
  isSavedReportDraftListRequest, isReportingDraftSource } from
  '../../../shared/contracts/reporting/saved-reports'
import type { SavedReportDraftCreateRequest, SavedReportDraftGetRequest,
  SavedReportDraftListRequest, SavedReportDraftListResult,
  SavedReportDraftRecord } from '../../../shared/contracts/reporting/saved-reports'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { authorizeSavedReportDraft } from './reporting.saved.access'
import { appendSavedReportDraftAudit } from './reporting.saved.audit'

const select = { id: true, legalEntityId: true, branchId: true,
  name: true, dataSource: true, status: true, visibility: true,
  calculationBasis: true, reportDefinition: true, filterDefinition: true,
  version: true, createdAt: true, allowManualExecution: true,
  allowScheduling: true, allowExport: true, isSystemReport: true,
  ownerMembershipId: true, createdById: true, originDeviceId: true,
  idempotencyKey: true } as const satisfies Prisma.SavedReportSelect

type DraftRow = Prisma.SavedReportGetPayload<{ select: typeof select }>
function record(row: DraftRow): SavedReportDraftRecord {
  const filters = row.filterDefinition
  const definition = row.reportDefinition
  if (row.status !== 'DRAFT' || row.visibility !== 'PRIVATE' ||
      row.calculationBasis !== 'OPERATIONAL_CURRENT' || row.isSystemReport ||
      row.allowManualExecution || row.allowScheduling || row.allowExport ||
      !row.legalEntityId || !row.branchId || !isReportingDraftSource(row.dataSource) ||
      !reportingObject(filters) || !reportingUtc(filters.fromInclusive) ||
      !reportingUtc(filters.toExclusive) ||
      Date.parse(filters.toExclusive) <= Date.parse(filters.fromInclusive) ||
      !reportingObject(definition) || definition.type !== 'STATUS_COUNTS_ONLY' ||
      definition.version !== 1 || definition.dataSource !== row.dataSource ||
      definition.isExecutable !== false || definition.isMonetaryVerified !== false ||
      definition.isAuditVerified !== false)
    throw new RpcFault('CONFLICT')
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    name: row.name, dataSource: row.dataSource,
    fromInclusive: filters.fromInclusive, toExclusive: filters.toExclusive,
    status: 'DRAFT', visibility: 'PRIVATE', calculationBasis: 'OPERATIONAL_CURRENT',
    version: row.version, createdAt: row.createdAt.toISOString(), executionEnabled: false,
    schedulingEnabled: false, exportEnabled: false, auditChainVerified: false }
}
function replayMatches(row: DraftRow, input: SavedReportDraftCreateRequest,
  membershipId: string, userId: string, deviceId: string): boolean {
  if (row.ownerMembershipId !== membershipId || row.createdById !== userId ||
      row.originDeviceId !== deviceId || row.name !== input.name ||
      row.dataSource !== input.dataSource || row.legalEntityId !== input.legalEntityId ||
      row.branchId !== input.branchId || row.idempotencyKey !== input.idempotencyKey)
    return false
  const saved = record(row)
  return saved.fromInclusive === input.fromInclusive && saved.toExclusive === input.toExclusive
}
export const reportingSavedService = {
  async listDrafts(context: RpcContext, input: SavedReportDraftListRequest): Promise<SavedReportDraftListResult> {
    if (!isSavedReportDraftListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSavedReportDraft(context, input, input.dataSource)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, ownerMembershipId: actor.membershipId,
        dataSource: input.dataSource, status: 'DRAFT' as const,
        visibility: 'PRIVATE' as const, isSystemReport: false }
      const [total, rows] = await Promise.all([
        tx.savedReport.count({ where }),
        tx.savedReport.findMany({ where, select, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: input.pageSize, skip: (input.page - 1) * input.pageSize })
      ])
      if (!Number.isSafeInteger(total)) throw new RpcFault('CONFLICT')
      return { items: rows.map(record), total, page: input.page,
        pageSize: input.pageSize } satisfies SavedReportDraftListResult
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },
  async getDraft(context: RpcContext, input: SavedReportDraftGetRequest): Promise<SavedReportDraftRecord | null> {
    if (!isSavedReportDraftGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.SAVED_MANAGE, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    const db = await connectDatabase()
    const row = await db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      return tx.savedReport.findFirst({ where: { tenantId: actor.tenantId,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        ownerMembershipId: actor.membershipId, id: input.reportId,
        status: 'DRAFT', visibility: 'PRIVATE', isSystemReport: false }, select })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    if (!row) return null
    // Keep historical POS rows stored; they are no longer accessible/creatable.
    if (row.dataSource === 'POS') throw new RpcFault('ACCESS_DENIED')
    if (!isReportingDraftSource(row.dataSource)) throw new RpcFault('CONFLICT')
    await authorizeSavedReportDraft(context, input, row.dataSource)
    return record(row)
  },
  async createDraft(context: RpcContext, input: SavedReportDraftCreateRequest): Promise<SavedReportDraftRecord> {
    if (!isSavedReportDraftCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSavedReportDraft(context, input, input.dataSource)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireReportingActiveScope(tx, actor, input)
        const prior = await tx.savedReport.findFirst({ where: {
          tenantId: actor.tenantId, ownerMembershipId: actor.membershipId,
          idempotencyKey: input.idempotencyKey }, select })
        if (prior) {
          if (!replayMatches(prior, input, actor.membershipId, actor.userId, actor.deviceId))
            throw new RpcFault('CONFLICT')
          return record(prior)
        }
        const row = await tx.savedReport.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, ownerMembershipId: actor.membershipId,
          reportKey: `reporting.draft.${randomUUID()}`, name: input.name,
          normalizedName: input.name.toLowerCase(),
          status: 'DRAFT', visibility: 'PRIVATE', dataSource: input.dataSource,
          calculationBasis: 'OPERATIONAL_CURRENT', isSystemReport: false,
          isSystemProtected: false, allowManualExecution: false,
          allowScheduling: false, allowExport: false, allowSharing: false,
          requiresLivePermissionCheck: true, requiresFreshData: true,
          containsFinancialData: ['SALES', 'PURCHASES', 'PAYMENTS', 'GENERAL_LEDGER']
            .includes(input.dataSource), containsPersonalData: false,
          containsSensitiveData: false,
          requiresReconciliation: input.dataSource === 'PAYMENTS' || input.dataSource === 'GENERAL_LEDGER',
          reportDefinition: { type: 'STATUS_COUNTS_ONLY', version: 1,
            dataSource: input.dataSource, isExecutable: false,
            isMonetaryVerified: false, isAuditVerified: false },
          filterDefinition: { fromInclusive: input.fromInclusive,
            toExclusive: input.toExclusive },
          idempotencyKey: input.idempotencyKey, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId,
          defaultOutputFormat: 'JSON'
        }, select })
        await appendSavedReportDraftAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, reportId: row.id, dataSource: input.dataSource })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2002','P2003','P2025','P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
      throw error
    }
  }
}
