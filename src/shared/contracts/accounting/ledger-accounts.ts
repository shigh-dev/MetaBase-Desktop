// src\shared\contracts\accounting\ledger-accounts.ts
import { accountingObject, accountingKeys, accountingId, accountingCode,
  accountingText, accountingCurrency, accountingPage, accountingScope,
  ACCOUNTING_TYPES, ACCOUNTING_BALANCES, ACCOUNTING_CURRENCY_POLICIES,
  ACCOUNTING_ACCOUNT_STATUSES } from './accounting-common'
import type { AccountingAccountType, AccountingBalance, AccountingCurrencyPolicy,
  AccountingAccountStatus, AccountingPage, AccountingPageResult, AccountingScope } from './accounting-common'
export const ACCOUNTING_ACCOUNT_METHODS = {
  LIST: 'accounting.accounts.list', GET: 'accounting.accounts.get',
  CREATE_DRAFT: 'accounting.accounts.create-draft'
} as const
export interface LedgerAccountListRequest extends AccountingPage {
  readonly status?: AccountingAccountStatus
}
export interface LedgerAccountGetRequest extends AccountingScope { readonly accountId: string }
export interface LedgerAccountCreateRequest extends AccountingScope {
  readonly code: string
  readonly name: string
  readonly type: AccountingAccountType
  readonly normalBalance: AccountingBalance
  readonly currencyPolicy: AccountingCurrencyPolicy
  readonly currencyCode?: string
  readonly parentLedgerAccountId?: string
  readonly isPostable: boolean
}
export interface LedgerAccountRecord {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly type: AccountingAccountType
  readonly normalBalance: AccountingBalance
  readonly currencyPolicy: AccountingCurrencyPolicy
  readonly currencyCode: string | null
  readonly parentLedgerAccountId: string | null
  readonly hierarchyDepth: number
  readonly status: AccountingAccountStatus
  readonly isPostable: boolean
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}
export type LedgerAccountListResult = AccountingPageResult<LedgerAccountRecord>
export function isLedgerAccountListRequest(v: unknown): v is LedgerAccountListRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId', 'page', 'pageSize'], ['status']) &&
    accountingPage(v) && (v.status === undefined || ACCOUNTING_ACCOUNT_STATUSES.some(s => s === v.status))
}
export function isLedgerAccountGetRequest(v: unknown): v is LedgerAccountGetRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId', 'accountId']) &&
    accountingScope(v) && accountingId(v.accountId)
}
export function isLedgerAccountCreateRequest(v: unknown): v is LedgerAccountCreateRequest {
  if (!accountingObject(v) || !accountingKeys(v,
    ['legalEntityId','code','name','type','normalBalance','currencyPolicy','isPostable'],
    ['currencyCode','parentLedgerAccountId'])) return false
  return accountingScope(v) && accountingCode(v.code) && accountingText(v.name) &&
    ACCOUNTING_TYPES.some(t => t === v.type) && ACCOUNTING_BALANCES.some(t => t === v.normalBalance) &&
    ACCOUNTING_CURRENCY_POLICIES.some(t => t === v.currencyPolicy) &&
    typeof v.isPostable === 'boolean' &&
    (v.currencyPolicy === 'SPECIFIC_CURRENCY' ? accountingCurrency(v.currencyCode) : v.currencyCode === undefined) &&
    (v.parentLedgerAccountId === undefined || accountingId(v.parentLedgerAccountId))
}
