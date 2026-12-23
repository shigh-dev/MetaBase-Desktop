// src\main\modules\accounting\accounting.journals.integrity.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isJournalIntegrityRequest } from '../../../shared/contracts/accounting/journal-integrity'
import type { JournalIntegrityRequest, JournalIntegrityResult,
  JournalIntegrityBlocker } from '../../../shared/contracts/accounting/journal-integrity'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from './accounting.access'
import { inspectJournalIntegrityTotals } from './accounting.journals.integrity.logic'

export const accountingJournalsIntegrityService = {
  async inspect(ctx: RpcContext, input: JournalIntegrityRequest): Promise<JournalIntegrityResult> {
    if (!isJournalIntegrityRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const journal = await tx.journalEntry.findFirst({ where: {
        ...scope, id: input.journalEntryId
      }, select: { id: true, version: true, status: true, sourceType: true,
        sourceDocumentId: true, accountingPeriodId: true, accountingDate: true,
        baseCurrencyCode: true, baseDebitMinor: true, baseCreditMinor: true,
        lineCount: true, postedLineCount: true, postedAt: true, postedById: true,
        postingHash: true, reversedAt: true, reversedById: true, lines: { select: { lineKey: true, lineNumber: true,
          ledgerAccountId: true, currencyCode: true, debitMinor: true, creditMinor: true,
          baseDebitMinor: true, baseCreditMinor: true, fxRateNumerator: true,
          fxRateDenominator: true, fxRateSource:true, accountCodeSnapshot: true,
          accountTypeSnapshot: true, normalBalanceSnapshot: true
        }, orderBy: { lineNumber: 'asc' }, take: 10001 } } })
      const blockers: JournalIntegrityBlocker[] = ['AUDIT_CHAIN_UNVERIFIED',
        'POSTING_ENGINE_NOT_ENABLED']
      if (!journal) return { journalEntryId: input.journalEntryId, status: null,
        sourceType: null, version: null, lineCount: 0, baseDebitMinor: '0',
        baseCreditMinor: '0', totalsStructurallyBalanced: false,
        auditEventFound: false, auditChainVerified: false,
        canPostNow: false, postingPerformedByInspection: false,
        blockers: [...blockers, 'JOURNAL_NOT_FOUND'] }
      const totals = inspectJournalIntegrityTotals(journal)
      blockers.push(...totals.blockers)
      if (journal.sourceType !== 'MANUAL') {
        blockers.push('EXTERNAL_SOURCE_UNVERIFIED')
        if (!journal.sourceDocumentId) blockers.push('SOURCE_REFERENCE_INCOMPLETE')
      }
      const [period, audit, accounts, postedSiblings] = await Promise.all([
        tx.accountingPeriod.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, id: journal.accountingPeriodId
        }, select: { id: true, startsAt: true, endsAt: true, baseCurrencyCode: true } }),
        tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, resourceType: 'JOURNAL_ENTRY',
          resourceId: journal.id,
          ...(journal.status === 'DRAFT' ? { actionCode: 'JOURNAL_DRAFT_CREATE' } : {})
        }, select: { id: true } }),
        tx.ledgerAccount.findMany({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId,
          id: { in: [...new Set(journal.lines.map(line => line.ledgerAccountId))] }
        }, select: { id: true, code: true, type: true, normalBalance: true,
          status: true }, take: 10001 }),
        journal.sourceType !== 'MANUAL' && journal.sourceDocumentId
          ? tx.journalEntry.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, branchId: input.branchId,
            sourceType: journal.sourceType, sourceDocumentId: journal.sourceDocumentId,
            postingPurpose: 'PRIMARY', status: 'POSTED' } }) : Promise.resolve(0)
      ])
      if (!period) blockers.push('PERIOD_MISSING')
      else {
        if (period.baseCurrencyCode !== journal.baseCurrencyCode)
          blockers.push('PERIOD_CURRENCY_MISMATCH')
        if (journal.accountingDate < period.startsAt || journal.accountingDate >= period.endsAt)
          blockers.push('PERIOD_DATE_MISMATCH')
      }
      if (!audit && journal.status === 'DRAFT') blockers.push('DRAFT_AUDIT_MISSING')
      if (postedSiblings > 1) blockers.push('POSTED_SOURCE_DUPLICATE')
      const accountMap = new Map(accounts.map(account => [account.id, account]))
      for (const line of journal.lines) {
        const account = accountMap.get(line.ledgerAccountId)
        if (!account) blockers.push('ACCOUNT_MISSING')
        else {
          if (journal.status === 'DRAFT' && (account.code !== line.accountCodeSnapshot ||
              account.type !== line.accountTypeSnapshot ||
              account.normalBalance !== line.normalBalanceSnapshot))
            blockers.push('ACCOUNT_SNAPSHOT_MISMATCH')
          if (journal.status === 'DRAFT' && account.status !== 'ACTIVE')
            blockers.push('ACCOUNT_INACTIVE_FOR_DRAFT')
        }
      }
      return { journalEntryId: journal.id, status: journal.status,
        sourceType: journal.sourceType, version: journal.version,
        lineCount: journal.lineCount, baseDebitMinor: journal.baseDebitMinor.toString(),
        baseCreditMinor: journal.baseCreditMinor.toString(),
        totalsStructurallyBalanced: totals.balanced &&
          !blockers.includes('JOURNAL_LINES_INVALID'), auditEventFound: Boolean(audit),
        auditChainVerified: false, canPostNow: false,
        postingPerformedByInspection: false, blockers: [...new Set(blockers)] }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
