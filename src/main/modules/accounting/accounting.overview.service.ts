// src\main\modules\accounting\accounting.overview.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isAccountingOverviewRequest } from '../../../shared/contracts/accounting/accounting-overview'
import type { AccountingOverviewRequest, AccountingOverviewResult,
  AccountingOverviewWarning } from '../../../shared/contracts/accounting/accounting-overview'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from './accounting.access'

export const accountingOverviewService = {
  async summary(ctx: RpcContext, input: AccountingOverviewRequest): Promise<AccountingOverviewResult> {
    if (!isAccountingOverviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId }
      const [accountsTotal, accountsActive, periodsPlanned, periodsOpen,
        journalsDraft, journalsPosted, rulesDraft, rulesActive,
        postedJournalsWithoutEvidence, openPeriodsWithPostingEnabled] = await Promise.all([
        tx.ledgerAccount.count({ where: scope }),
        tx.ledgerAccount.count({ where: { ...scope, status: 'ACTIVE' } }),
        tx.accountingPeriod.count({ where: { ...scope, status: 'PLANNED' } }),
        tx.accountingPeriod.count({ where: { ...scope, status: 'OPEN' } }),
        tx.journalEntry.count({ where: { ...scope, status: 'DRAFT' } }),
        tx.journalEntry.count({ where: { ...scope, status: 'POSTED' } }),
        tx.postingRule.count({ where: { ...scope, status: 'DRAFT' } }),
        tx.postingRule.count({ where: { ...scope, status: 'ACTIVE' } }),
        tx.journalEntry.count({ where: { ...scope, status: 'POSTED', OR: [
          { postedAt: null }, { postedById: null }, { postingHash: null }
        ] } }),
        tx.accountingPeriod.count({ where: { ...scope, status: 'OPEN', OR: [
          { allowManualPosting: true }, { allowAutomaticPosting: true }
        ] } })
      ])
      const warnings: AccountingOverviewWarning[] = [
        'POSTING_ENGINE_NOT_IMPLEMENTED', 'AUDIT_CHAIN_UNVERIFIED',
        'LEDGER_BALANCES_UNVERIFIED'
      ]
      if (postedJournalsWithoutEvidence > 0) warnings.push('POSTED_JOURNAL_EVIDENCE_INCOMPLETE')
      if (openPeriodsWithPostingEnabled > 0) warnings.push('OPEN_PERIOD_POSTING_ENABLED')
      if (rulesActive > 0) warnings.push('ACTIVE_POSTING_RULE_WITHOUT_ENGINE')
      return { legalEntityId: input.legalEntityId, accountsTotal, accountsActive,
        periodsPlanned, periodsOpen, journalsDraft, journalsPosted,
        rulesDraft, rulesActive, postedJournalsWithoutEvidence,
        openPeriodsWithPostingEnabled, warnings,
        ledgerBalancesVerified: false, auditChainVerified: false,
        canPostNow: false, financialPostingPerformed: false }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
