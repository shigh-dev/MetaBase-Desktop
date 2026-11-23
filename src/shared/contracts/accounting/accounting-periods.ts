// src\shared\contracts\accounting\accounting-periods.ts
import { accountingObject, accountingKeys, accountingId, accountingCode,
  accountingText, accountingPage, accountingScope, accountingIso } from './accounting-common'
import type { AccountingPage, AccountingPageResult, AccountingScope } from './accounting-common'
export const ACCOUNTING_PERIOD_METHODS = {
  LIST: 'accounting.periods.list', GET: 'accounting.periods.get',
  PLAN: 'accounting.periods.plan'
} as const
export const ACCOUNTING_PERIOD_STATUSES = ['PLANNED','OPEN','SOFT_CLOSED','CLOSED','LOCKED'] as const
export type AccountingPeriodStatus = typeof ACCOUNTING_PERIOD_STATUSES[number]
export interface AccountingPeriodListRequest extends AccountingPage { readonly fiscalYearId?: string }
export interface AccountingPeriodGetRequest extends AccountingScope { readonly periodId: string }
export interface AccountingPeriodPlanRequest extends AccountingScope {
  readonly fiscalYearId: string
  readonly periodCode: string
  readonly name: string
  readonly periodNumber: number
  readonly startsAt: string
  readonly endsAt: string
}
export interface AccountingPeriodRecord {
  readonly id: string
  readonly fiscalYearId: string
  readonly periodCode: string
  readonly name: string
  readonly baseCurrencyCode: string
  readonly periodNumber: number
  readonly type: 'REGULAR' | 'OPENING' | 'ADJUSTMENT' | 'CLOSING'
  readonly status: AccountingPeriodStatus
  readonly startsAt: string
  readonly endsAt: string
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}
export type AccountingPeriodListResult = AccountingPageResult<AccountingPeriodRecord>
export function isAccountingPeriodListRequest(v: unknown): v is AccountingPeriodListRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId','page','pageSize'], ['fiscalYearId']) &&
    accountingPage(v) && (v.fiscalYearId === undefined || accountingId(v.fiscalYearId))
}
export function isAccountingPeriodGetRequest(v: unknown): v is AccountingPeriodGetRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId','periodId']) &&
    accountingScope(v) && accountingId(v.periodId)
}
export function isAccountingPeriodPlanRequest(v: unknown): v is AccountingPeriodPlanRequest {
  return accountingObject(v) && accountingKeys(v,
    ['legalEntityId','fiscalYearId','periodCode','name','periodNumber','startsAt','endsAt']) &&
    accountingScope(v) && accountingId(v.fiscalYearId) && accountingCode(v.periodCode) &&
    accountingText(v.name) && Number.isSafeInteger(v.periodNumber) &&
    typeof v.periodNumber === 'number' && v.periodNumber >= 1 && v.periodNumber <= 24 &&
    accountingIso(v.startsAt) && accountingIso(v.endsAt) && v.startsAt < v.endsAt
}
