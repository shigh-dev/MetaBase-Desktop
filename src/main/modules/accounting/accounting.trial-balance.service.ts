// src/main/modules/accounting/accounting.trial-balance.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_PERMISSIONS, authorizeAccounting, requireAccountingDevice } from './accounting.access'
import { isAccountingTrialBalanceRequest } from
  '../../../shared/contracts/accounting/accounting-trial-balance'
import type { AccountingTrialBalanceRequest, AccountingTrialBalanceResult,
  TrialBalanceAccountRow, TrialBalanceWarning } from
  '../../../shared/contracts/accounting/accounting-trial-balance'

/** Read-only, capped by account-page size. Does not certify completeness or audit integrity. */
export const accountingTrialBalanceService = {
  async read(ctx: RpcContext, input: AccountingTrialBalanceRequest): Promise<AccountingTrialBalanceResult> {
    if (!isAccountingTrialBalanceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId)
    const db = await connectDatabase()
    await requireAccountingDevice(db, actor, input.legalEntityId, input.branchId)
    const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId }
    const settings = await db.legalEntitySettings.findFirst({ where: scope,
      select: { functionalCurrencyCode: true } })
    if (!settings?.functionalCurrencyCode) throw new RpcFault('CONFLICT')
    const asOf = new Date(input.asOfExclusive)
    const entry: Prisma.JournalEntryWhereInput = {
      ...scope, branchId: input.branchId, baseCurrencyCode: settings.functionalCurrencyCode,
      status: { in: ['POSTED','REVERSED'] }, postedAt: { not: null },
      accountingDate: { lt: asOf }
    }
    const [totalAccounts, accounts, overall, incompleteEvidence, reversed, unassigned, otherCurrency] = await Promise.all([
      db.ledgerAccount.count({ where: scope }),
      db.ledgerAccount.findMany({ where: scope,
        select: { id: true, code: true, name: true, type: true },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      db.journalLine.aggregate({ where: { ...scope, entry },
        _sum: { baseDebitMinor: true, baseCreditMinor: true } }),
      db.journalEntry.findFirst({ where: { ...entry, OR: [
        { postingHash: null }, { postedById: null }, { postedLineCount: 0 }
      ] }, select: { id: true } }),
      db.journalEntry.findFirst({ where: { ...entry, OR: [
        { status: 'REVERSED' }, { type: 'REVERSAL' }, { reversesJournalEntryId: { not: null } }
      ] }, select: { id: true } }),
      db.journalEntry.findFirst({ where: { ...scope, branchId: null,
        status: { in: ['POSTED','REVERSED'] }, postedAt: { not: null },
        accountingDate: { lt: asOf } }, select: { id: true } }),
      db.journalEntry.findFirst({ where: { ...scope, branchId: input.branchId,
        status: { in: ['POSTED','REVERSED'] }, postedAt: { not: null },
        accountingDate: { lt: asOf },
        baseCurrencyCode: { not: settings.functionalCurrencyCode }
      }, select: { id: true } })
    ])
    const ids = accounts.map(a => a.id)
    const sums = ids.length ? await db.journalLine.groupBy({
      by: ['ledgerAccountId'], where: { ...scope, ledgerAccountId: { in: ids }, entry },
      _sum: { baseDebitMinor: true, baseCreditMinor: true }
    }) : []
    const byAccount = new Map(sums.map(s => [s.ledgerAccountId, s]))
    const items: TrialBalanceAccountRow[] = accounts.map(account => {
      const sum = byAccount.get(account.id)
      const debit = sum?._sum.baseDebitMinor ?? 0n
      const credit = sum?._sum.baseCreditMinor ?? 0n
      const net = debit - credit
      return { id: account.id, code: account.code, name: account.name, type: account.type,
        debitMinor: debit.toString(), creditMinor: credit.toString(),
        netDebitMinor: (net > 0n ? net : 0n).toString(),
        netCreditMinor: (net < 0n ? -net : 0n).toString() }
    })
    const totalDebit = overall._sum.baseDebitMinor ?? 0n
    const totalCredit = overall._sum.baseCreditMinor ?? 0n
    const warnings: TrialBalanceWarning[] = ['LEDGER_NOT_AUDITED']
    if (incompleteEvidence) warnings.push('POSTING_EVIDENCE_INCOMPLETE')
    if (reversed) warnings.push('REVERSALS_REQUIRE_REVIEW')
    if (unassigned) warnings.push('UNASSIGNED_JOURNALS_EXCLUDED')
    if (otherCurrency) warnings.push('CURRENCY_MISMATCH')
    return { legalEntityId: input.legalEntityId, branchId: input.branchId,
      currencyCode: settings.functionalCurrencyCode, asOfExclusive: input.asOfExclusive,
      items, totalAccounts, page: input.page, pageSize: input.pageSize,
      totalDebitMinor: totalDebit.toString(), totalCreditMinor: totalCredit.toString(),
      balanced: totalDebit === totalCredit, verified: false, warnings }
  }
}
