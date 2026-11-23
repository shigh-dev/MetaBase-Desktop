// src\shared\contracts\accounting\journal-posting-readiness.ts
import { accountingObject, accountingKeys, accountingBranchScope, accountingId
} from './accounting-common'
import type { AccountingBranchScope } from './accounting-common'

export const ACCOUNTING_POSTING_METHODS = {
  PREVIEW_MANUAL: 'accounting.posting.preview-manual'
} as const

export interface JournalPostingPreviewRequest extends AccountingBranchScope {
  readonly journalEntryId: string
}

export type JournalPostingBlocker =
  'POSTING_NOT_IMPLEMENTED' | 'APPROVAL_NOT_VERIFIED' | 'AUDIT_CHAIN_NOT_VERIFIED' |
  'JOURNAL_NOT_FOUND' | 'SOURCE_NOT_MANUAL_DRAFT' | 'PERIOD_NOT_OPEN' |
  'PERIOD_POSTING_DISABLED' | 'PERIOD_NOT_FOUND' | 'PERIOD_DATE_INVALID' |
  'FISCAL_YEAR_NOT_OPEN' | 'BASE_CURRENCY_MISMATCH' |
  'JOURNAL_LINES_INVALID' | 'JOURNAL_TOTALS_INVALID' |
  'JOURNAL_POSTING_EVIDENCE_CONFLICT' | 'ACCOUNT_NOT_ACTIVE' |
  'ACCOUNT_POSTING_PROHIBITED' | 'ACCOUNT_CURRENCY_MISMATCH' |
  'ACCOUNT_SNAPSHOT_MISMATCH' | 'DRAFT_AUDIT_EVENT_MISSING'

export interface JournalPostingReadinessResult {
  readonly journalEntryId: string
  readonly status: string | null
  readonly sourceType: string | null
  readonly accountingPeriodId: string | null
  readonly baseCurrencyCode: string | null
  readonly baseDebitMinor: string
  readonly baseCreditMinor: string
  readonly lineCount: number
  readonly blockers: readonly JournalPostingBlocker[]
  readonly canPostNow: false
  readonly postingPerformed: false
  readonly approvalVerified: false
  readonly auditChainVerified: false
}

export function isJournalPostingPreviewRequest(value: unknown): value is JournalPostingPreviewRequest {
  return accountingObject(value) &&
    accountingKeys(value, ['legalEntityId', 'branchId', 'journalEntryId']) &&
    accountingBranchScope(value) && accountingId(value.journalEntryId)
}
