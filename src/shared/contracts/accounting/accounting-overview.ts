// src\shared\contracts\accounting\accounting-overview.ts
import { accountingObject, accountingKeys, accountingScope } from './accounting-common'
import type { AccountingScope } from './accounting-common'

export const ACCOUNTING_OVERVIEW_METHODS = {
  SUMMARY: 'accounting.overview.summary'
} as const

export interface AccountingOverviewRequest extends AccountingScope {}

export const ACCOUNTING_OVERVIEW_WARNINGS = [
  'POSTED_JOURNAL_EVIDENCE_INCOMPLETE',
  'OPEN_PERIOD_POSTING_ENABLED',
  'ACTIVE_POSTING_RULE_WITHOUT_ENGINE',
  'POSTING_ENGINE_NOT_IMPLEMENTED',
  'MANUAL_POSTING_NOT_IMPLEMENTED',
  'AUDIT_CHAIN_UNVERIFIED',
  'LEDGER_BALANCES_UNVERIFIED'
] as const
export type AccountingOverviewWarning = typeof ACCOUNTING_OVERVIEW_WARNINGS[number]

export interface AccountingOverviewResult {
  readonly legalEntityId: string
  readonly accountsTotal: number
  readonly accountsActive: number
  readonly periodsPlanned: number
  readonly periodsOpen: number
  readonly journalsDraft: number
  readonly journalsPosted: number
  readonly rulesDraft: number
  readonly rulesActive: number
  readonly postedJournalsWithoutEvidence: number
  readonly openPeriodsWithPostingEnabled: number
  readonly warnings: readonly AccountingOverviewWarning[]
  readonly ledgerBalancesVerified: false
  readonly auditChainVerified: false
  readonly canPostNow: false
  readonly financialPostingPerformed: false
}

export function isAccountingOverviewRequest(value: unknown): value is AccountingOverviewRequest {
  return accountingObject(value) && accountingKeys(value, ['legalEntityId']) &&
    accountingScope(value)
}
