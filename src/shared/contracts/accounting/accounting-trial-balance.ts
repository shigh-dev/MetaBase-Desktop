// src/shared/contracts/accounting/accounting-trial-balance.ts
import { accountingObject, accountingKeys, accountingBranchScope,
  accountingIso } from './accounting-common'
import type { AccountingBranchScope, AccountingAccountType } from './accounting-common'
export const ACCOUNTING_TRIAL_BALANCE_METHODS = { READ: 'accounting.trial-balance.read' } as const
export interface AccountingTrialBalanceRequest extends AccountingBranchScope {
  readonly asOfExclusive: string
  readonly page: number
  readonly pageSize: number
}
export interface TrialBalanceAccountRow {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly type: AccountingAccountType
  readonly debitMinor: string
  readonly creditMinor: string
  readonly netDebitMinor: string
  readonly netCreditMinor: string
}
export type TrialBalanceWarning = 'LEDGER_NOT_AUDITED' | 'UNASSIGNED_JOURNALS_EXCLUDED' |
  'REVERSALS_REQUIRE_REVIEW' | 'CURRENCY_MISMATCH' | 'POSTING_EVIDENCE_INCOMPLETE'
export interface AccountingTrialBalanceResult {
  readonly legalEntityId: string
  readonly branchId: string
  readonly currencyCode: string
  readonly asOfExclusive: string
  readonly items: readonly TrialBalanceAccountRow[]
  readonly totalAccounts: number
  readonly page: number
  readonly pageSize: number
  readonly totalDebitMinor: string
  readonly totalCreditMinor: string
  readonly balanced: boolean
  readonly verified: false
  readonly warnings: readonly TrialBalanceWarning[]
}
export function isAccountingTrialBalanceRequest(v: unknown): v is AccountingTrialBalanceRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','branchId','asOfExclusive','page','pageSize']) &&
    accountingBranchScope(v) && accountingIso(v.asOfExclusive) &&
    typeof v.page === 'number' && Number.isSafeInteger(v.page) && v.page >= 1 && v.page <= 1000 &&
    typeof v.pageSize === 'number' && Number.isSafeInteger(v.pageSize) && v.pageSize >= 1 && v.pageSize <= 40
}
