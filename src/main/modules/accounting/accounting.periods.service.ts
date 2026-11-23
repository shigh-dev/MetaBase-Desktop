// src\main\modules\accounting\accounting.periods.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isAccountingPeriodListRequest, isAccountingPeriodGetRequest,
  isAccountingPeriodPlanRequest } from '../../../shared/contracts/accounting/accounting-periods'
import type { AccountingPeriodListRequest, AccountingPeriodGetRequest,
  AccountingPeriodPlanRequest, AccountingPeriodRecord, AccountingPeriodListResult
} from '../../../shared/contracts/accounting/accounting-periods'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { appendAccountingAudit } from './accounting.audit'
const selected = { id: true, fiscalYearId: true, periodCode: true, name: true,
  baseCurrencyCode: true, periodNumber: true, type: true, status: true,
  startsAt: true, endsAt: true, version: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.AccountingPeriodSelect
type PeriodRow = Prisma.AccountingPeriodGetPayload<{ select: typeof selected }>
function record(row: PeriodRow): AccountingPeriodRecord {
  return { ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }
}
export const accountingPeriodsService = {
  async list(ctx: RpcContext, input: AccountingPeriodListRequest): Promise<AccountingPeriodListResult> {
    if (!isAccountingPeriodListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.PERIODS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      ...(input.fiscalYearId ? { fiscalYearId: input.fiscalYearId } : {}) }
    const [total, rows] = await Promise.all([
      db.accountingPeriod.count({ where }),
      db.accountingPeriod.findMany({ where, select: selected,
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(record), total, page: input.page, pageSize: input.pageSize }
  },
  async get(ctx: RpcContext, input: AccountingPeriodGetRequest): Promise<AccountingPeriodRecord | null> {
    if (!isAccountingPeriodGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.PERIODS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const row = await db.accountingPeriod.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, id: input.periodId }, select: selected })
    return row ? record(row) : null
  },
  async plan(ctx: RpcContext, input: AccountingPeriodPlanRequest): Promise<AccountingPeriodRecord> {
    if (!isAccountingPeriodPlanRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.PERIODS_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireAccountingDevice(tx, actor, input.legalEntityId)
        const [fiscal, settings] = await Promise.all([
          tx.fiscalYear.findFirst({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, id: input.fiscalYearId,
            status: { in: ['DRAFT','OPEN'] } },
            select: { startsAt: true, endsAt: true } }),
          tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId }, select: { functionalCurrencyCode: true } })
        ])
        const startsAt = new Date(input.startsAt)
        const endsAt = new Date(input.endsAt)
        if (!fiscal || !settings || startsAt < fiscal.startsAt || endsAt > fiscal.endsAt)
          throw new RpcFault('INVALID_REQUEST')
        const currency = await tx.currency.findFirst({ where: {
          code: settings.functionalCurrencyCode, status: 'ACTIVE'
        }, select: { id: true } })
        if (!currency) throw new RpcFault('INVALID_REQUEST')
        const overlap = await tx.accountingPeriod.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          fiscalYearId: input.fiscalYearId, type: 'REGULAR',
          startsAt: { lt: endsAt }, endsAt: { gt: startsAt }
        }, select: { id: true } })
        if (overlap) throw new RpcFault('CONFLICT')
        const row = await tx.accountingPeriod.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          fiscalYearId: input.fiscalYearId, baseCurrencyCode: settings.functionalCurrencyCode,
          periodCode: input.periodCode, name: input.name.trim(),
          periodNumber: input.periodNumber, type: 'REGULAR', status: 'PLANNED',
          startsAt, endsAt, allowManualPosting: false, allowAutomaticPosting: false,
          allowBackdatedPosting: false, requiresCloseApproval: true,
          isSystemProtected: false, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId
        }, select: selected })
        await appendAccountingAudit(tx, actor, { legalEntityId: input.legalEntityId,
          actionCode: 'ACCOUNTING_PERIOD_PLAN', resourceType: 'ACCOUNTING_PERIOD',
          resourceId: row.id, afterVersion: row.version,
          fields: ['periodCode','periodNumber','startsAt','endsAt','baseCurrencyCode','status'] })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return accountingFailure(error) }
  }
}
