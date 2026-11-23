// src\main\modules\accounting\accounting.posting.readiness.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isJournalPostingPreviewRequest } from '../../../shared/contracts/accounting/journal-posting-readiness'
import type { JournalPostingPreviewRequest, JournalPostingReadinessResult,
  JournalPostingBlocker } from '../../../shared/contracts/accounting/journal-posting-readiness'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice
} from './accounting.access'
import { validatePostingTotals } from './accounting.posting.validation'

export const accountingPostingReadinessService = {
  async previewManual(ctx: RpcContext,
    input: JournalPostingPreviewRequest): Promise<JournalPostingReadinessResult> {
    if (!isJournalPostingPreviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    await db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    const baseWhere = { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId }
    const journal = await db.journalEntry.findFirst({ where: {
      ...baseWhere, id: input.journalEntryId
    }, select: {
      id: true, type: true, sourceType: true, status: true, accountingPeriodId: true,
      accountingDate: true, baseCurrencyCode: true, baseDebitMinor: true,
      baseCreditMinor: true, lineCount: true, postedLineCount: true,
      requiresApproval: true, approvedById: true, approvalReference: true,
      postedById: true, postedAt: true, postingHash: true, isSystemGenerated: true,
      lines: { select: { lineKey: true, lineNumber: true, ledgerAccountId: true,
        currencyCode: true, debitMinor: true, creditMinor: true,
        baseDebitMinor: true, baseCreditMinor: true, accountCodeSnapshot: true,
        accountTypeSnapshot: true, normalBalanceSnapshot: true,
        partyAccountId: true, source: true }, orderBy: { lineNumber: 'asc' } }
    } })
    const blockers: JournalPostingBlocker[] = ['POSTING_NOT_IMPLEMENTED',
      'APPROVAL_NOT_VERIFIED', 'AUDIT_CHAIN_NOT_VERIFIED']
    if (!journal) blockers.push('JOURNAL_NOT_FOUND')
    else {
      if (journal.status !== 'DRAFT' || journal.sourceType !== 'MANUAL' ||
          journal.type !== 'GENERAL' || journal.isSystemGenerated)
        blockers.push('SOURCE_NOT_MANUAL_DRAFT')
      if (journal.postedAt || journal.postedById || journal.postingHash)
        blockers.push('JOURNAL_POSTING_EVIDENCE_CONFLICT')
      blockers.push(...validatePostingTotals({
        baseCurrencyCode: journal.baseCurrencyCode,
        lineCount: journal.lineCount, postedLineCount: journal.postedLineCount,
        baseDebitMinor: journal.baseDebitMinor, baseCreditMinor: journal.baseCreditMinor,
        lines: journal.lines
      }))
      const [period, audit, settings] = await Promise.all([
        db.accountingPeriod.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, id: journal.accountingPeriodId
        }, select: { id: true, status: true, startsAt: true, endsAt: true,
          baseCurrencyCode: true, fiscalYearId: true,
          allowManualPosting: true, allowAutomaticPosting: true } }),
        db.auditEvent.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          resourceType: 'JOURNAL_ENTRY', resourceId: journal.id,
          actionCode: 'JOURNAL_DRAFT_CREATE', outcome: 'SUCCESS'
        }, select: { id: true } }),
        db.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId
        }, select: { functionalCurrencyCode: true } })
      ])
      if (!audit) blockers.push('DRAFT_AUDIT_EVENT_MISSING')
      if (!period) blockers.push('PERIOD_NOT_FOUND')
      else {
        if (period.status !== 'OPEN') blockers.push('PERIOD_NOT_OPEN')
        if (!period.allowManualPosting || period.allowAutomaticPosting)
          blockers.push('PERIOD_POSTING_DISABLED')
        if (journal.accountingDate < period.startsAt || journal.accountingDate >= period.endsAt)
          blockers.push('PERIOD_DATE_INVALID')
        if (journal.baseCurrencyCode !== period.baseCurrencyCode || !settings ||
            settings.functionalCurrencyCode !== period.baseCurrencyCode)
          blockers.push('BASE_CURRENCY_MISMATCH')
        const fiscal = await db.fiscalYear.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, id: period.fiscalYearId, status: 'OPEN'
        }, select: { id: true } })
        if (!fiscal) blockers.push('FISCAL_YEAR_NOT_OPEN')
      }
      const ids = [...new Set(journal.lines.map(line => line.ledgerAccountId))]
      const accounts = await db.ledgerAccount.findMany({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        id: { in: ids }
      }, select: { id: true, status: true, isPostable: true,
        isControlAccount: true, isSystemProtected: true, allowManualPosting: true,
        currencyPolicy: true, currencyCode: true, code: true,
        type: true, normalBalance: true } })
      const accountMap = new Map(accounts.map(account => [account.id, account]))
      for (const line of journal.lines) {
        const account = accountMap.get(line.ledgerAccountId)
        if (!account || account.status !== 'ACTIVE') blockers.push('ACCOUNT_NOT_ACTIVE')
        if (!account || !account.isPostable || account.isControlAccount ||
            account.isSystemProtected || !account.allowManualPosting ||
            line.partyAccountId !== null || line.source !== 'MANUAL')
          blockers.push('ACCOUNT_POSTING_PROHIBITED')
        if (account && account.currencyPolicy === 'SPECIFIC_CURRENCY' &&
            account.currencyCode !== journal.baseCurrencyCode)
          blockers.push('ACCOUNT_CURRENCY_MISMATCH')
        if (account && (account.code !== line.accountCodeSnapshot ||
            account.type !== line.accountTypeSnapshot ||
            account.normalBalance !== line.normalBalanceSnapshot))
          blockers.push('ACCOUNT_SNAPSHOT_MISMATCH')
      }
    }
    return { journalEntryId: input.journalEntryId,
      status: journal?.status ?? null, sourceType: journal?.sourceType ?? null,
      accountingPeriodId: journal?.accountingPeriodId ?? null,
      baseCurrencyCode: journal?.baseCurrencyCode ?? null,
      baseDebitMinor: (journal?.baseDebitMinor ?? 0n).toString(),
      baseCreditMinor: (journal?.baseCreditMinor ?? 0n).toString(),
      lineCount: journal?.lineCount ?? 0,
      blockers: [...new Set(blockers)], canPostNow: false, postingPerformed: false,
      approvalVerified: false, auditChainVerified: false }
  }
}
