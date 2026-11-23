// src\shared\contracts\accounting\journal-integrity.ts
import { accountingObject, accountingKeys, accountingBranchScope, accountingId } from './accounting-common'
import type { AccountingBranchScope } from './accounting-common'

export const ACCOUNTING_JOURNAL_INTEGRITY_METHODS = {
  INSPECT: 'accounting.journals.inspect-integrity'
} as const
export interface JournalIntegrityRequest extends AccountingBranchScope {
  readonly journalEntryId: string
}
export type JournalIntegrityBlocker =
  'JOURNAL_NOT_FOUND' | 'JOURNAL_LINES_INVALID' | 'JOURNAL_TOTALS_INVALID' |
  'JOURNAL_POSTING_EVIDENCE_CONFLICT' | 'JOURNAL_REVERSAL_EVIDENCE_MISSING' |
  'SOURCE_REFERENCE_INCOMPLETE' |
  'EXTERNAL_SOURCE_UNVERIFIED' | 'PERIOD_MISSING' | 'PERIOD_CURRENCY_MISMATCH' |
  'PERIOD_DATE_MISMATCH' | 'ACCOUNT_MISSING' | 'ACCOUNT_SNAPSHOT_MISMATCH' |
  'ACCOUNT_INACTIVE_FOR_DRAFT' | 'DRAFT_AUDIT_MISSING' | 'AUDIT_CHAIN_UNVERIFIED' |
  'POSTING_ENGINE_NOT_ENABLED' | 'POSTED_SOURCE_DUPLICATE' |
  'FOREIGN_CURRENCY_FX_UNVERIFIED'
export interface JournalIntegrityResult {
  readonly journalEntryId: string
  readonly status: string | null
  readonly sourceType: string | null
  readonly version: number | null
  readonly lineCount: number
  readonly baseDebitMinor: string
  readonly baseCreditMinor: string
  readonly totalsStructurallyBalanced: boolean
  readonly auditEventFound: boolean
  readonly auditChainVerified: false
  readonly canPostNow: false
  readonly postingPerformedByInspection: false
  readonly blockers: readonly JournalIntegrityBlocker[]
}
export function isJournalIntegrityRequest(v: unknown): v is JournalIntegrityRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','branchId','journalEntryId']) &&
    accountingBranchScope(v) && accountingId(v.journalEntryId)
}
