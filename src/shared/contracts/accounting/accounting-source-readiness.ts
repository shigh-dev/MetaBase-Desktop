// src\shared\contracts\accounting\accounting-source-readiness.ts
import { accountingObject, accountingKeys, accountingBranchScope, accountingId } from './accounting-common'
import type { AccountingBranchScope } from './accounting-common'

export const ACCOUNTING_SOURCE_METHODS = {
  INSPECT: 'accounting.sources.inspect-posting-readiness'
} as const
export const ACCOUNTING_SOURCE_TYPES = [
  'SALES_INVOICE', 'SALES_RETURN', 'PURCHASE_INVOICE', 'PURCHASE_RETURN',
  'PAYMENT', 'REFUND', 'PARTY_OPENING'
] as const
export type AccountingSourceType = typeof ACCOUNTING_SOURCE_TYPES[number]
export interface AccountingSourceReadinessRequest extends AccountingBranchScope {
  readonly sourceType: AccountingSourceType
  readonly sourceDocumentId: string
}
export type AccountingSourceBlocker =
  'SOURCE_NOT_FOUND' | 'SOURCE_NOT_POSTED' | 'SOURCE_POSTING_EVIDENCE_MISSING' |
  'SOURCE_AUDIT_NOT_FOUND' | 'SOURCE_AUDIT_CHAIN_UNVERIFIED' |
  'SOURCE_APPROVAL_UNVERIFIED' | 'SOURCE_TAX_AND_TOTALS_UNVERIFIED' |
  'PAYMENT_SETTLEMENT_UNVERIFIED' | 'SOURCE_AMOUNT_INVALID' |
  'POSTED_JOURNAL_ALREADY_EXISTS' | 'JOURNAL_DRAFT_CONFLICT' |
  'POSTING_RULE_SET_NOT_ACTIVE' | 'POSTING_RULE_EXECUTION_NOT_IMPLEMENTED' |
  'ACCOUNTING_PERIOD_UNSELECTED' | 'SOURCE_LIFECYCLE_NOT_VERIFIED'
export interface AccountingSourceReadinessResult {
  readonly sourceType: AccountingSourceType
  readonly sourceDocumentId: string
  readonly sourceStatus: string | null
  readonly sourceVersion: number | null
  readonly sourceStructurallyPosted: boolean
  readonly sourceAuditEventFound: boolean
  readonly journalCount: number
  readonly postedJournalCount: number
  readonly activePostingRuleCount: number
  readonly canPostNow: false
  readonly journalCreated: false
  readonly auditChainVerified: false
  readonly blockers: readonly AccountingSourceBlocker[]
}
export function isAccountingSourceReadinessRequest(value: unknown):
  value is AccountingSourceReadinessRequest {
  return accountingObject(value) && accountingKeys(value,
    ['legalEntityId','branchId','sourceType','sourceDocumentId']) &&
    accountingBranchScope(value) && ACCOUNTING_SOURCE_TYPES.some(t => t === value.sourceType) &&
    accountingId(value.sourceDocumentId)
}
