// src\main\modules\accounting\accounting.periods.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isAccountingPeriodOpenRequest } from '../../../shared/contracts/accounting/accounting-period-lifecycle'
import type { AccountingPeriodOpenRequest, AccountingPeriodOpenPreview,
  AccountingPeriodOpenResult, AccountingPeriodOpenBlocker
} from '../../../shared/contracts/accounting/accounting-period-lifecycle'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { appendAccountingLifecycleAudit } from './accounting.lifecycle.audit'

async function inspect(tx: Prisma.TransactionClient, tenantId: string,
  input: AccountingPeriodOpenRequest): Promise<AccountingPeriodOpenPreview> {
  const where = { tenantId, legalEntityId: input.legalEntityId, id: input.periodId }
  const period = await tx.accountingPeriod.findFirst({ where, select: {
    id: true, fiscalYearId: true, baseCurrencyCode: true,
    status: true, type: true, version: true, startsAt: true, endsAt: true,
    isSystemProtected: true, allowManualPosting: true, allowAutomaticPosting: true,
    postedEntryCount: true, openedAt: true
  } })
  const blockers: AccountingPeriodOpenBlocker[] = []
  if (!period) blockers.push('PERIOD_NOT_FOUND')
  else {
    if (period.version !== input.expectedVersion) blockers.push('PERIOD_VERSION_CHANGED')
    if (period.status !== 'PLANNED') blockers.push('PERIOD_NOT_PLANNED')
    if (period.type !== 'REGULAR') blockers.push('PERIOD_NOT_REGULAR')
    if (period.isSystemProtected) blockers.push('PERIOD_SYSTEM_PROTECTED')
    if (period.allowManualPosting || period.allowAutomaticPosting || period.openedAt)
      blockers.push('PERIOD_FLAGS_INCONSISTENT')
    const [fiscal, settings, currency, overlap, posted] = await Promise.all([
      tx.fiscalYear.findFirst({ where: { tenantId, legalEntityId: input.legalEntityId,
        id: period.fiscalYearId, status: 'OPEN' }, select: { id: true } }),
      tx.legalEntitySettings.findFirst({ where: {
        tenantId, legalEntityId: input.legalEntityId
      }, select: { functionalCurrencyCode: true } }),
      tx.currency.findFirst({ where: {
        code: period.baseCurrencyCode, status: 'ACTIVE'
      }, select: { id: true } }),
      tx.accountingPeriod.findFirst({ where: {
        tenantId, legalEntityId: input.legalEntityId, id: { not: input.periodId },
        status: 'OPEN', startsAt: { lt: period.endsAt },
        endsAt: { gt: period.startsAt }
      }, select: { id: true } }),
      tx.journalEntry.count({ where: { tenantId, legalEntityId: input.legalEntityId,
        accountingPeriodId: input.periodId, status: 'POSTED' } })
    ])
    if (!fiscal) blockers.push('FISCAL_YEAR_NOT_OPEN')
    if (!settings || settings.functionalCurrencyCode !== period.baseCurrencyCode)
      blockers.push('BASE_CURRENCY_CHANGED')
    if (!currency) blockers.push('CURRENCY_INACTIVE')
    if (overlap) blockers.push('PERIOD_OVERLAP')
    if (period.postedEntryCount !== 0n || posted !== 0)
      blockers.push('PERIOD_POSTED_ACTIVITY')
  }
  return { periodId: input.periodId, currentStatus: period?.status ?? null,
    version: period?.version ?? null, canOpenReadOnly: blockers.length === 0,
    blockers, manualPostingEnabled: false, automaticPostingEnabled: false,
    financialPostingPerformed: false }
}

export const accountingPeriodsLifecycleService = {
  async previewOpen(ctx: RpcContext,
    input: AccountingPeriodOpenRequest): Promise<AccountingPeriodOpenPreview> {
    if (!isAccountingPeriodOpenRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.PERIODS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId)
      return inspect(tx, actor.tenantId, input)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },
  async openReadOnly(ctx: RpcContext,
    input: AccountingPeriodOpenRequest): Promise<AccountingPeriodOpenResult> {
    if (!isAccountingPeriodOpenRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.PERIODS_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireAccountingDevice(tx, actor, input.legalEntityId)
        const preview = await inspect(tx, actor.tenantId, input)
        if (!preview.canOpenReadOnly) throw new RpcFault('CONFLICT')
        const openedAt = new Date()
        const result = await tx.accountingPeriod.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          id: input.periodId, status: 'PLANNED', version: input.expectedVersion,
          allowManualPosting: false, allowAutomaticPosting: false,
          postedEntryCount: 0n
        }, data: { status: 'OPEN', openedById: actor.userId, openedAt,
          updatedById: actor.userId, version: { increment: 1 } } })
        if (result.count !== 1) throw new RpcFault('CONFLICT')
        await appendAccountingLifecycleAudit(tx, actor, {
          legalEntityId: input.legalEntityId, actionCode: 'ACCOUNTING_PERIOD_OPEN_READ_ONLY',
          resourceType: 'ACCOUNTING_PERIOD', resourceId: input.periodId,
          beforeStatus: 'PLANNED', afterStatus: 'OPEN',
          beforeVersion: input.expectedVersion, afterVersion: input.expectedVersion + 1
        })
        return { id: input.periodId, status: 'OPEN', version: input.expectedVersion + 1,
          openedAt: openedAt.toISOString(), manualPostingEnabled: false,
          automaticPostingEnabled: false, financialPostingPerformed: false }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return accountingFailure(error) }
  }
}
