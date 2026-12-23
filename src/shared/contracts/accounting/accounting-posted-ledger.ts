// src/shared/contracts/accounting/accounting-posted-ledger.ts
import { accountingObject, accountingKeys, accountingBranchScope, accountingId,
  accountingIso } from './accounting-common'
import type { AccountingBranchScope } from './accounting-common'

export const ACCOUNTING_POSTED_LEDGER_METHODS = {
  LIST: 'accounting.posted-ledger.list', GET: 'accounting.posted-ledger.get'
} as const
export const ACCOUNTING_POSTED_SOURCE_TYPES = [
  'MANUAL','OPENING_BALANCE','PARTY_OPENING','SALES_INVOICE','SALES_RETURN','PURCHASE_INVOICE',
  'PURCHASE_RETURN','PAYMENT','REFUND','EXPENSE','STOCK_MOVEMENT',
  'STOCK_ADJUSTMENT','STOCK_COUNT','STOCK_TRANSFER','POS_SESSION_CLOSE',
  'CURRENCY_REVALUATION','PERIOD_CLOSING','OTHER'
] as const
export type AccountingPostedSourceType = typeof ACCOUNTING_POSTED_SOURCE_TYPES[number]
export type AccountingPostedStatus = 'POSTED' | 'REVERSED'

export interface PostedLedgerListRequest extends AccountingBranchScope {
  readonly pageSize: number
  readonly cursorId?: string
  readonly sourceType?: AccountingPostedSourceType
  readonly before?: string
  readonly from?: string
}
export interface PostedLedgerGetRequest extends AccountingBranchScope {
  readonly journalEntryId: string
  readonly linePage: number
  readonly linePageSize: number
}
export interface PostedLedgerItem {
  readonly id: string
  readonly entryCode: string
  readonly description: string
  readonly sourceType: AccountingPostedSourceType
  readonly status: AccountingPostedStatus
  readonly sourceDocumentNumber: string | null
  readonly accountingDate: string
  readonly baseCurrencyCode: string
  readonly baseDebitMinor: string
  readonly baseCreditMinor: string
  readonly lineCount: number
  readonly postedAt: string
  readonly hasPostingEvidence: boolean
}
export interface PostedLedgerLine {
  readonly id: string
  readonly lineNumber: number
  readonly accountCode: string
  readonly accountName: string | null
  readonly currencyCode: string
  readonly baseDebitMinor: string
  readonly baseCreditMinor: string
  readonly debitMinor: string
  readonly creditMinor: string
}
export interface PostedLedgerListResult {
  readonly items: readonly PostedLedgerItem[]
  readonly nextCursorId: string | null
  readonly hasMore: boolean
}
export interface PostedLedgerGetResult {
  readonly entry: PostedLedgerItem
  readonly lines: readonly PostedLedgerLine[]
  readonly linePage: number
  readonly linePageSize: number
  readonly hasMoreLines: boolean
}
const safePageSize = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 40
const safePage = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 1000
export function isPostedLedgerListRequest(v: unknown): v is PostedLedgerListRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId','branchId','pageSize'],
    ['cursorId','sourceType','before','from']) && accountingBranchScope(v) &&
    safePageSize(v.pageSize) && (v.cursorId === undefined || accountingId(v.cursorId)) &&
    (v.sourceType === undefined || ACCOUNTING_POSTED_SOURCE_TYPES.some(s => s === v.sourceType)) &&
    (v.before === undefined || accountingIso(v.before)) &&
    (v.from === undefined || accountingIso(v.from)) &&
    (v.from === undefined || v.before === undefined ||
      (typeof v.from === 'string' && typeof v.before === 'string' && v.from < v.before))
}
export function isPostedLedgerGetRequest(v: unknown): v is PostedLedgerGetRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','branchId','journalEntryId','linePage','linePageSize']) &&
    accountingBranchScope(v) && accountingId(v.journalEntryId) &&
    safePage(v.linePage) && safePageSize(v.linePageSize)
}
