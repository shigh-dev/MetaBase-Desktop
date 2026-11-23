// src\shared\contracts\accounting\journal-drafts.ts
import { accountingObject, accountingKeys, accountingId, accountingCode,
  accountingText, accountingPage, accountingBranchScope, accountingIso,
  accountingMinor, accountingKey } from './accounting-common'
import type { AccountingPageResult, AccountingBranchScope } from './accounting-common'
export const ACCOUNTING_JOURNAL_METHODS = {
  LIST: 'accounting.journals.list', GET: 'accounting.journals.get',
  CREATE_DRAFT: 'accounting.journals.create-draft'
} as const
export interface JournalListRequest extends AccountingBranchScope {
  readonly page: number
  readonly pageSize: number
}
export interface JournalGetRequest extends AccountingBranchScope { readonly journalEntryId: string }
export interface JournalDraftLineInput {
  readonly lineKey: string
  readonly ledgerAccountId: string
  readonly debitMinor: string
  readonly creditMinor: string
}
export interface JournalCreateDraftRequest extends AccountingBranchScope {
  readonly accountingPeriodId: string
  readonly entryCode: string
  readonly description: string
  readonly accountingDate: string
  readonly idempotencyKey: string
  readonly lines: readonly JournalDraftLineInput[]
}
export interface JournalDraftLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly ledgerAccountId: string
  readonly accountCodeSnapshot: string
  readonly currencyCode: string
  readonly debitMinor: string
  readonly creditMinor: string
}
export interface JournalDraftRecord {
  readonly id: string
  readonly entryCode: string
  readonly accountingPeriodId: string
  readonly branchId: string | null
  readonly baseCurrencyCode: string
  readonly type: 'GENERAL'
  readonly status: 'DRAFT'
  readonly sourceType: 'MANUAL'
  readonly description: string
  readonly accountingDate: string
  readonly baseDebitMinor: string
  readonly baseCreditMinor: string
  readonly lineCount: number
  readonly version: number
  readonly lines: readonly JournalDraftLineRecord[]
  readonly createdAt: string
}
export type JournalListResult = AccountingPageResult<JournalDraftRecord>
function line(v: unknown): v is JournalDraftLineInput {
  return accountingObject(v) && accountingKeys(v,
    ['lineKey','ledgerAccountId','debitMinor','creditMinor']) &&
    accountingCode(v.lineKey) && accountingId(v.ledgerAccountId) &&
    accountingMinor(v.debitMinor) && accountingMinor(v.creditMinor) &&
    ((v.debitMinor !== '0' && v.creditMinor === '0') ||
     (v.debitMinor === '0' && v.creditMinor !== '0'))
}
export function isJournalListRequest(v: unknown): v is JournalListRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','branchId','page','pageSize']) && accountingBranchScope(v) &&
    accountingPage(v)
}
export function isJournalGetRequest(v: unknown): v is JournalGetRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','branchId','journalEntryId']) &&
    accountingBranchScope(v) && accountingId(v.journalEntryId)
}
export function isJournalCreateDraftRequest(v: unknown): v is JournalCreateDraftRequest {
  if (!accountingObject(v) || !accountingKeys(v,
    ['legalEntityId','branchId','accountingPeriodId','entryCode','description',
      'accountingDate','idempotencyKey','lines'])) return false
  if (!accountingBranchScope(v) || !accountingId(v.accountingPeriodId) ||
    !accountingCode(v.entryCode) || !accountingText(v.description, 3, 240) ||
    !accountingIso(v.accountingDate) || !accountingKey(v.idempotencyKey) ||
    !Array.isArray(v.lines) || v.lines.length < 2 || v.lines.length > 30 ||
    !v.lines.every(line)) return false
  return new Set(v.lines.map(x => x.lineKey)).size === v.lines.length
}
